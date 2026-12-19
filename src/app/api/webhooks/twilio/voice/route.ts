import { type NextRequest, NextResponse } from "next/server";
import {
  buildMissedCallSms,
  getAppBaseUrl,
  isTwilioConfigured,
  sendDay1Email,
  sendTwilioSms,
  twimlResponse,
  verifyTwilioWebhookRequest,
  xmlEscape,
} from "@/lib/comms";
import { normalizeUsPhone } from "@/lib/domain";
import { getSupabaseAdmin } from "@/lib/supabase";

const ANSWERED_STATUSES = new Set(["completed", "answered"]);
const SLUG_RE = /^[a-z0-9-]{1,64}$/;

function parseFormParams(rawBody: string): Record<string, string> {
  const search = new URLSearchParams(rawBody);
  const out: Record<string, string> = {};
  for (const [k, v] of search.entries()) {
    out[k] = v;
  }
  return out;
}

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const params = parseFormParams(rawBody);

  const sigCheck = verifyTwilioWebhookRequest(req, params);
  if (!sigCheck.ok) {
    return NextResponse.json({ ok: false, error: sigCheck.error }, { status: sigCheck.status });
  }

  const callSid = (params.CallSid || "").trim();
  const callerPhone = normalizeUsPhone(params.From || "");
  const toPhone = normalizeUsPhone(params.To || "");
  const dialStatus = (params.DialCallStatus || params.CallStatus || "no-answer")
    .trim()
    .toLowerCase();

  if (!callSid || !callerPhone) {
    return twimlResponse(
      `<Say voice="alice">Sorry, we could not process your call right now. Please text us back shortly.</Say>`
    );
  }

  // Never send missed-call text-backs if the groomer actually answered the call
  if (ANSWERED_STATUSES.has(dialStatus)) {
    return twimlResponse("");
  }

  try {
    const sb = getSupabaseAdmin();

    // Locate tenant by assigned Twilio number, or fallback query ?tenant=slug for local dev testing
    const querySlug = req.nextUrl.searchParams.get("tenant")?.trim().toLowerCase() ?? "";
    let tenant: {
      id: string;
      slug: string;
      business_name: string;
      owner_email: string;
      twilio_number: string | null;
      a2p_status: string;
    } | null = null;

    if (toPhone) {
      const { data } = await sb
        .from("tenants")
        .select("id, slug, business_name, owner_email, twilio_number, a2p_status")
        .eq("twilio_number", toPhone)
        .maybeSingle();
      tenant = data;
    }

    if (!tenant && SLUG_RE.test(querySlug)) {
      const { data } = await sb
        .from("tenants")
        .select("id, slug, business_name, owner_email, twilio_number, a2p_status")
        .eq("slug", querySlug)
        .maybeSingle();
      tenant = data;
    }

    if (!tenant) {
      return twimlResponse(
        `<Say voice="alice">Thanks for calling. Please leave a message and we will get back to you soon.</Say>`
      );
    }

    // Deduplicate by CallSid so Twilio retries never double-text callers
    const { data: existingCall } = await sb
      .from("missed_calls")
      .select("id")
      .eq("call_sid", callSid)
      .maybeSingle();

    if (existingCall) {
      return twimlResponse(
        `<Say voice="alice">Thanks for calling ${xmlEscape(tenant.business_name)}. Please check your texts for our quick quote link.</Say>`
      );
    }

    // Check A2P 10DLC / TCPA opt-out list
    const { data: optOutRow } = await sb
      .from("opt_outs")
      .select("phone")
      .eq("phone", callerPhone)
      .maybeSingle();

    const optOutBlocked = Boolean(optOutRow);
    const appUrl = getAppBaseUrl(req);
    const bookingUrl = `${appUrl}/book/${encodeURIComponent(tenant.slug)}?phone=${encodeURIComponent(callerPhone)}`;
    const smsBody = buildMissedCallSms(tenant.business_name, bookingUrl);

    let smsSent = false;
    let smsSid: string | null = null;
    let day1EmailSent = false;

    if (!optOutBlocked) {
      if (tenant.a2p_status === "approved" && isTwilioConfigured() && tenant.twilio_number) {
        const result = await sendTwilioSms({
          to: callerPhone,
          from: tenant.twilio_number,
          body: smsBody,
        });
        smsSent = result.sent;
        smsSid = result.sid;

        await sb.from("sms_logs").insert({
          tenant_id: tenant.id,
          direction: "outbound",
          to_phone: callerPhone,
          from_phone: tenant.twilio_number,
          body: smsBody,
          channel: "twilio",
          provider_sid: result.sid,
        });
      }

      // Day-1 fallback while A2P 10DLC approves (or if Twilio send failed / unconfigured)
      if (!smsSent) {
        const emailResult = await sendDay1Email({
          to: tenant.owner_email,
          subject: `Missed Van Call from ${callerPhone} — Reply in 1 Tap`,
          text: [
            `Hi! ${tenant.business_name} just missed a call from ${callerPhone} (status: ${dialStatus}).`,
            ``,
            `While US A2P 10DLC approves automated SMS, tap to call or copy/send this ready reply:`,
            smsBody,
            ``,
            `Booking link: ${bookingUrl}`,
          ].join("\n"),
        });
        day1EmailSent = emailResult.sent;

        await sb.from("sms_logs").insert({
          tenant_id: tenant.id,
          direction: "outbound",
          to_phone: callerPhone,
          from_phone: tenant.twilio_number ?? toPhone,
          body: smsBody,
          channel: "day1_email",
          provider_sid: emailResult.messageId,
        });
      }
    }

    await sb.from("missed_calls").insert({
      tenant_id: tenant.id,
      call_sid: callSid,
      caller_phone: callerPhone,
      dial_status: dialStatus,
      sms_sent: smsSent,
      sms_sid: smsSid,
      day1_email_sent: day1EmailSent,
      opt_out_blocked: optOutBlocked,
    });

    if (optOutBlocked) {
      return twimlResponse(
        `<Say voice="alice">Hi, thanks for calling ${xmlEscape(tenant.business_name)}. We are hands-on grooming a pup right now and cannot pick up. Please visit our website or call back later.</Say>`
      );
    }

    const spokenTail = smsSent
      ? "Check your text messages right now for our 30-second instant quote and route link."
      : "We saved your number and will text or call you back with our 30-second quote link right after this pup is finished.";

    return twimlResponse(
      `<Say voice="alice">Hi, thanks for calling ${xmlEscape(tenant.business_name)}. We are hands-on grooming a pup right now and cannot grab the phone. ${xmlEscape(spokenTail)}</Say>`
    );
  } catch (err) {
    console.error("Twilio voice webhook error:", err);
    return twimlResponse(
      `<Say voice="alice">Thanks for calling. We are currently grooming and will return your call shortly.</Say>`
    );
  }
}

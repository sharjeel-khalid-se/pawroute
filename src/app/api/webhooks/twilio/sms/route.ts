import { type NextRequest, NextResponse } from "next/server";
import {
  getAppBaseUrl,
  twimlResponse,
  verifyTwilioWebhookRequest,
  xmlEscape,
} from "@/lib/comms";
import { normalizeUsPhone } from "@/lib/domain";
import { getSupabaseAdmin } from "@/lib/supabase";

const OPT_OUT_KEYWORDS = new Set([
  "STOP",
  "STOPALL",
  "UNSUBSCRIBE",
  "CANCEL",
  "END",
  "QUIT",
]);
const OPT_IN_KEYWORDS = new Set(["START", "YES", "UNSTOP"]);
const HELP_KEYWORDS = new Set(["HELP", "INFO"]);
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

  const fromPhone = normalizeUsPhone(params.From || "");
  const toPhone = normalizeUsPhone(params.To || "");
  const messageSid = (params.MessageSid || "").trim() || null;
  const text = (params.Body || "").trim();
  const keyword = text.toUpperCase();

  if (!fromPhone) {
    return twimlResponse("");
  }

  try {
    const sb = getSupabaseAdmin();

    const querySlug = req.nextUrl.searchParams.get("tenant")?.trim().toLowerCase() ?? "";
    let tenant: {
      id: string;
      slug: string;
      business_name: string;
      owner_phone: string;
      twilio_number: string | null;
    } | null = null;

    if (toPhone) {
      const { data } = await sb
        .from("tenants")
        .select("id, slug, business_name, owner_phone, twilio_number")
        .eq("twilio_number", toPhone)
        .maybeSingle();
      tenant = data;
    }

    if (!tenant && SLUG_RE.test(querySlug)) {
      const { data } = await sb
        .from("tenants")
        .select("id, slug, business_name, owner_phone, twilio_number")
        .eq("slug", querySlug)
        .maybeSingle();
      tenant = data;
    }

    await sb.from("sms_logs").insert({
      tenant_id: tenant?.id ?? null,
      direction: "inbound",
      to_phone: toPhone ?? tenant?.twilio_number ?? "",
      from_phone: fromPhone,
      body: text.slice(0, 1000),
      channel: "twilio",
      provider_sid: messageSid,
    });

    const brand = tenant?.business_name ?? "PawRoute";

    if (OPT_OUT_KEYWORDS.has(keyword)) {
      await sb.from("opt_outs").upsert(
        {
          phone: fromPhone,
          keyword,
          opted_out_at: new Date().toISOString(),
        },
        { onConflict: "phone" }
      );

      return twimlResponse(
        `<Message>${xmlEscape(`You have been unsubscribed from ${brand} texts. No further messages will be sent. Reply START anytime to opt back in.`)}</Message>`
      );
    }

    if (OPT_IN_KEYWORDS.has(keyword)) {
      await sb.from("opt_outs").delete().eq("phone", fromPhone);

      return twimlResponse(
        `<Message>${xmlEscape(`You are opted back in to ${brand} appointment texts. Msg&data rates may apply. Reply STOP to opt out.`)}</Message>`
      );
    }

    if (HELP_KEYWORDS.has(keyword)) {
      const contact = tenant?.owner_phone ? ` Contact: ${tenant.owner_phone}.` : "";
      return twimlResponse(
        `<Message>${xmlEscape(`${brand} appointment notifications. Msg&data rates may apply.${contact} Reply STOP to opt out.`)}</Message>`
      );
    }

    // Do not auto-reply if caller is currently opted out
    const { data: optedOut } = await sb
      .from("opt_outs")
      .select("phone")
      .eq("phone", fromPhone)
      .maybeSingle();

    if (optedOut || !tenant) {
      return twimlResponse("");
    }

    const appUrl = getAppBaseUrl(req);
    const bookingUrl = `${appUrl}/book/${encodeURIComponent(tenant.slug)}?phone=${encodeURIComponent(fromPhone)}`;
    const replyText = `Hi! This is ${tenant.business_name}. Check our day in your neighborhood, get an instant quote & lock a spot in 30 sec: ${bookingUrl} (Reply STOP to opt out)`;

    return twimlResponse(`<Message>${xmlEscape(replyText)}</Message>`);
  } catch (err) {
    console.error("Twilio SMS webhook error:", err);
    return twimlResponse("");
  }
}

import { type NextRequest, NextResponse } from "next/server";
import { timingSafeStringEqual } from "@/lib/auth";
import { isTwilioConfigured, sendDay1Email, sendTwilioSms } from "@/lib/comms";
import { formatMinutes12h, parseTimeToMinutes, zonedDateTimeToUtc } from "@/lib/schedule";
import { getSupabaseAdmin } from "@/lib/supabase";

function isCronAuthorized(req: NextRequest): boolean {
  const secret =
    process.env.CRON_SECRET?.trim() || process.env.PAWROUTE_WEBHOOK_SECRET?.trim();
  if (!secret || secret === "replace_with_32_random_chars") {
    return process.env.NODE_ENV !== "production";
  }

  const headerSecret = req.headers.get("x-pawroute-secret")?.trim() || "";
  if (headerSecret && timingSafeStringEqual(headerSecret, secret)) {
    return true;
  }

  const authHeader = req.headers.get("authorization")?.trim() || "";
  if (authHeader.toLowerCase().startsWith("bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer && timingSafeStringEqual(bearer, secret)) {
      return true;
    }
  }

  return false;
}

async function handleDueReminders(req: NextRequest) {
  if (!isCronAuthorized(req)) {
    return NextResponse.json({ ok: false, error: "Unauthorized." }, { status: 401 });
  }

  const dryRun = req.nextUrl.searchParams.get("dryRun") === "1";

  try {
    const sb = getSupabaseAdmin();
    const now = new Date();
    const minWindowMs = now.getTime() + 18 * 3600_000;
    const maxWindowMs = now.getTime() + 30 * 3600_000;

    // Fetch confirmed bookings over the next 3 calendar days with no 24h reminder sent yet
    const startDateFilter = new Date(now.getTime() - 86_400_000).toISOString().slice(0, 10);
    const endDateFilter = new Date(now.getTime() + 3 * 86_400_000).toISOString().slice(0, 10);

    const { data: candidates, error: queryError } = await sb
      .from("bookings")
      .select(
        "id, tenant_id, booking_ref, owner_name, owner_phone, owner_email, street_address, zip, pet_name, scheduled_date, start_time, policy_fee_amount"
      )
      .eq("status", "confirmed")
      .is("reminder_24h_sent_at", null)
      .gte("scheduled_date", startDateFilter)
      .lte("scheduled_date", endDateFilter)
      .limit(100);

    if (queryError) {
      return NextResponse.json({ ok: false, error: queryError.message }, { status: 500 });
    }

    if (!candidates || candidates.length === 0) {
      return NextResponse.json({ ok: true, dryRun, dueCount: 0, processed: [] });
    }

    const tenantIds = Array.from(new Set(candidates.map((c) => c.tenant_id)));
    const { data: tenants, error: tenantError } = await sb
      .from("tenants")
      .select("id, slug, business_name, timezone, twilio_number, a2p_status, no_show_fee")
      .in("id", tenantIds);

    if (tenantError) {
      return NextResponse.json({ ok: false, error: tenantError.message }, { status: 500 });
    }

    const tenantMap = new Map((tenants ?? []).map((t) => [t.id, t]));
    const { data: optOutRows } = await sb
      .from("opt_outs")
      .select("phone")
      .in(
        "phone",
        Array.from(new Set(candidates.map((c) => c.owner_phone)))
      );
    const optOutSet = new Set((optOutRows ?? []).map((o) => o.phone));

    const processed: Array<{
      bookingId: string;
      bookingRef: string;
      tenantSlug: string;
      channel: string;
      sent: boolean;
      message: string;
    }> = [];

    for (const b of candidates) {
      const tenant = tenantMap.get(b.tenant_id);
      if (!tenant) continue;

      const apptUtc = zonedDateTimeToUtc(b.scheduled_date, b.start_time, tenant.timezone);
      if (!apptUtc) continue;
      const ms = apptUtc.getTime();
      if (ms < minWindowMs || ms > maxWindowMs) continue;

      const startMins = parseTimeToMinutes(b.start_time);
      const timeLabel = startMins !== null ? formatMinutes12h(startMins) : b.start_time;
      const fee = b.policy_fee_amount || tenant.no_show_fee || 50;
      const reminderText = `Reminder from ${tenant.business_name}: ${b.pet_name}'s mobile groom is tomorrow (${b.scheduled_date}) at ${timeLabel} at ${b.street_address}. Need to adjust? Reply right away to avoid our $${fee} <24h cancellation fee. (Reply STOP to opt out)`;

      if (dryRun) {
        processed.push({
          bookingId: b.id,
          bookingRef: b.booking_ref,
          tenantSlug: tenant.slug,
          channel: optOutSet.has(b.owner_phone) ? "opted_out" : tenant.a2p_status,
          sent: false,
          message: reminderText,
        });
        continue;
      }

      let channel = "logged_only";
      let sent = false;

      if (
        !optOutSet.has(b.owner_phone) &&
        tenant.a2p_status === "approved" &&
        isTwilioConfigured() &&
        tenant.twilio_number
      ) {
        const smsRes = await sendTwilioSms({
          to: b.owner_phone,
          from: tenant.twilio_number,
          body: reminderText,
        });
        sent = smsRes.sent;
        channel = "twilio_sms";
        await sb.from("sms_logs").insert({
          tenant_id: tenant.id,
          direction: "outbound",
          to_phone: b.owner_phone,
          from_phone: tenant.twilio_number,
          body: reminderText,
          channel: "twilio",
          provider_sid: smsRes.sid,
        });
      } else if (b.owner_email) {
        const mailRes = await sendDay1Email({
          to: b.owner_email,
          subject: `Tomorrow: ${petLabel(b.pet_name)} Mobile Grooming (${timeLabel})`,
          text: reminderText,
        });
        sent = mailRes.sent;
        channel = "email";
      }

      await sb
        .from("bookings")
        .update({ reminder_24h_sent_at: new Date().toISOString() })
        .eq("id", b.id)
        .is("reminder_24h_sent_at", null);

      processed.push({
        bookingId: b.id,
        bookingRef: b.booking_ref,
        tenantSlug: tenant.slug,
        channel,
        sent,
        message: reminderText,
      });
    }

    return NextResponse.json({
      ok: true,
      dryRun,
      dueCount: processed.length,
      processed,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to process 24h reminders.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

function petLabel(name: string): string {
  return name.trim() || "Your Dog";
}

export async function GET(req: NextRequest) {
  return handleDueReminders(req);
}

export async function POST(req: NextRequest) {
  return handleDueReminders(req);
}

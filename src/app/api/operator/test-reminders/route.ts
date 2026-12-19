import { type NextRequest, NextResponse } from "next/server";
import { isOperatorRequestAuthorized } from "@/lib/auth";
import { formatMinutes12h, parseTimeToMinutes, zonedDateTimeToUtc } from "@/lib/schedule";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function GET(req: NextRequest) {
  if (!isOperatorRequestAuthorized(req)) {
    return NextResponse.json({ ok: false, error: "Unauthorized." }, { status: 401 });
  }

  try {
    const sb = getSupabaseAdmin();
    const now = new Date();
    const minWindowMs = now.getTime() + 18 * 3600_000;
    const maxWindowMs = now.getTime() + 30 * 3600_000;

    const startDate = new Date(now.getTime() - 86_400_000).toISOString().slice(0, 10);
    const endDate = new Date(now.getTime() + 3 * 86_400_000).toISOString().slice(0, 10);

    const { data: candidates, error } = await sb
      .from("bookings")
      .select("id, tenant_id, booking_ref, pet_name, scheduled_date, start_time, street_address")
      .eq("status", "confirmed")
      .is("reminder_24h_sent_at", null)
      .gte("scheduled_date", startDate)
      .lte("scheduled_date", endDate)
      .limit(100);

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    if (!candidates || candidates.length === 0) {
      return NextResponse.json({ ok: true, dueCount: 0, due: [] });
    }

    const { data: tenants } = await sb
      .from("tenants")
      .select("id, slug, business_name, timezone")
      .in(
        "id",
        Array.from(new Set(candidates.map((c) => c.tenant_id)))
      );
    const tenantMap = new Map((tenants ?? []).map((t) => [t.id, t]));

    const due = candidates
      .filter((b) => {
        const tenant = tenantMap.get(b.tenant_id);
        if (!tenant) return false;
        const utc = zonedDateTimeToUtc(b.scheduled_date, b.start_time, tenant.timezone);
        if (!utc) return false;
        return utc.getTime() >= minWindowMs && utc.getTime() <= maxWindowMs;
      })
      .map((b) => {
        const startMins = parseTimeToMinutes(b.start_time);
        return {
          bookingRef: b.booking_ref,
          petName: b.pet_name,
          scheduledDate: b.scheduled_date,
          timeLabel: startMins !== null ? formatMinutes12h(startMins) : b.start_time,
          tenantSlug: tenantMap.get(b.tenant_id)?.slug ?? "",
        };
      });

    return NextResponse.json({ ok: true, dueCount: due.length, due });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Reminder check failed.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

import { type NextRequest, NextResponse } from "next/server";
import { isOperatorRequestAuthorized } from "@/lib/auth";
import { getAppBaseUrl, isSmtpConfigured, isTwilioConfigured } from "@/lib/comms";
import { isGoogleCalendarConfigured } from "@/lib/gcal";
import { isStripeConfigured } from "@/lib/stripe";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function GET(req: NextRequest) {
  if (!isOperatorRequestAuthorized(req)) {
    return NextResponse.json({ ok: false, error: "Unauthorized." }, { status: 401 });
  }

  try {
    const sb = getSupabaseAdmin();
    const [tenantsRes, bookingsRes, callsRes, waitlistRes, leadsRes] = await Promise.all([
      sb
        .from("tenants")
        .select(
          "id, slug, business_name, owner_name, owner_email, owner_phone, area, timezone, twilio_number, a2p_status, no_show_fee, plan_tier, gcal_refresh_token, van_access_token, created_at"
        )
        .order("created_at", { ascending: false }),
      sb
        .from("bookings")
        .select("tenant_id, status, estimate_low, policy_fee_amount")
        .limit(500),
      sb.from("missed_calls").select("tenant_id, sms_sent").limit(500),
      sb.from("waitlist_leads").select("tenant_id").limit(500),
      sb
        .from("outreach_leads")
        .select(
          "id, business_name, owner_name, location, channel, ig_handle, email, phone, booking_signal, cold_dm, follow_up_day3, follow_up_day7, status, reply_notes, demo_preset, created_at"
        )
        .order("created_at", { ascending: true }),
    ]);

    if (tenantsRes.error) {
      return NextResponse.json({ ok: false, error: tenantsRes.error.message }, { status: 500 });
    }
    if (leadsRes.error) {
      return NextResponse.json({ ok: false, error: leadsRes.error.message }, { status: 500 });
    }

    const baseUrl = getAppBaseUrl(req);
    const bookingsByTenant = new Map<
      string,
      Array<{ status: string; estimate_low: number; policy_fee_amount: number }>
    >();
    for (const b of bookingsRes.data ?? []) {
      const list = bookingsByTenant.get(b.tenant_id) ?? [];
      list.push(b);
      bookingsByTenant.set(b.tenant_id, list);
    }

    const callsByTenant = new Map<string, number>();
    for (const c of callsRes.data ?? []) {
      callsByTenant.set(c.tenant_id, (callsByTenant.get(c.tenant_id) ?? 0) + 1);
    }

    const waitlistByTenant = new Map<string, number>();
    for (const w of waitlistRes.data ?? []) {
      waitlistByTenant.set(w.tenant_id, (waitlistByTenant.get(w.tenant_id) ?? 0) + 1);
    }

    const vans = (tenantsRes.data ?? []).map((t) => {
      const tBookings = bookingsByTenant.get(t.id) ?? [];
      const activeBookings = tBookings.filter((b) => b.status !== "canceled");
      const bookedRevenue = activeBookings
        .filter((b) => b.status === "confirmed" || b.status === "completed")
        .reduce((sum, b) => sum + (b.estimate_low || 0), 0);
      const noShowProtected = tBookings
        .filter((b) => b.status === "no_show_charged")
        .reduce((sum, b) => sum + (b.policy_fee_amount || t.no_show_fee || 50), 0);

      return {
        id: t.id,
        slug: t.slug,
        businessName: t.business_name,
        ownerName: t.owner_name,
        ownerEmail: t.owner_email,
        ownerPhone: t.owner_phone,
        area: t.area,
        timezone: t.timezone,
        twilioNumber: t.twilio_number,
        a2pStatus: t.a2p_status,
        planTier: t.plan_tier,
        gcalConnected: Boolean(t.gcal_refresh_token),
        bookingUrl: `${baseUrl}/book/${t.slug}`,
        vanUrl: `${baseUrl}/van/${t.slug}?key=${t.van_access_token}`,
        icsUrl: `${baseUrl}/api/tenants/${t.slug}/calendar.ics?key=${t.van_access_token}`,
        metrics: {
          bookingsCount: activeBookings.length,
          bookedRevenue,
          missedCallsCount: callsByTenant.get(t.id) ?? 0,
          waitlistBlockedCount: waitlistByTenant.get(t.id) ?? 0,
          noShowProtected,
        },
        createdAt: t.created_at,
      };
    });

    const integrations = {
      supabase: Boolean(
        process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
          process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
      ),
      stripe: Boolean(
        isStripeConfigured() && process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim()
      ),
      twilio: isTwilioConfigured(),
      gcal: isGoogleCalendarConfigured(),
      smtp: isSmtpConfigured(),
      n8n: Boolean(process.env.N8N_WEBHOOK_BASE_URL?.trim()),
    };

    return NextResponse.json({
      ok: true,
      vans,
      leads: leadsRes.data ?? [],
      integrations,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load operator overview.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

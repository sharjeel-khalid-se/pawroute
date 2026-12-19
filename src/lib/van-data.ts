import { timingSafeStringEqual } from "@/lib/auth";
import { isGoogleCalendarConfigured } from "@/lib/gcal";
import { formatMinutes12h, getTodayYmdInTimeZone, parseTimeToMinutes } from "@/lib/schedule";
import { getSupabaseAdmin } from "@/lib/supabase";

const SLUG_RE = /^[a-z0-9-]{1,64}$/;

export interface VanBookingItem {
  id: string;
  bookingRef: string;
  policyRef: string;
  status: string;
  ownerName: string;
  ownerPhone: string;
  ownerEmail: string | null;
  streetAddress: string;
  zip: string;
  petName: string;
  breed: string;
  dogSize: string;
  coatCondition: string;
  coatPhotoUrl: string | null;
  routeDay: string;
  scheduledDate: string;
  startTime: string;
  timeLabel: string;
  durationMinutes: number;
  estimateLow: number;
  estimateHigh: number;
  mattingSurcharge: number;
  cardLast4: string | null;
  hasCardOnFile: boolean;
  policyFeeAmount: number;
  noShowChargedAt: string | null;
  createdAt: string;
}

export interface VanMissedCallItem {
  id: string;
  callerPhone: string;
  dialStatus: string;
  smsSent: boolean;
  day1EmailSent: boolean;
  optOutBlocked: boolean;
  createdAt: string;
}

export interface VanWaitlistItem {
  id: string;
  ownerName: string;
  ownerPhone: string;
  ownerEmail: string | null;
  petName: string;
  breed: string;
  zip: string;
  coatCondition: string | null;
  coatPhotoUrl: string | null;
  status: string;
  notifiedAt: string | null;
  createdAt: string;
}

export interface VanDashboardPayload {
  tenant: {
    id: string;
    slug: string;
    businessName: string;
    ownerName: string;
    area: string;
    timezone: string;
    a2pStatus: string;
    twilioNumber: string | null;
    noShowFee: number;
    gcalConnected: boolean;
    gcalConfigured: boolean;
  };
  todayYmd: string;
  bookings: VanBookingItem[];
  missedCalls: VanMissedCallItem[];
  waitlist: VanWaitlistItem[];
  stats: {
    totalBookings: number;
    upcomingCount: number;
    completedCount: number;
    estimatedRevenue: number;
    missedCallsCaught: number;
    outOfZoneBlocked: number;
    noShowFeesProtected: number;
  };
}

export type VanLoadResult =
  | { ok: true; data: VanDashboardPayload }
  | { ok: false; status: 400 | 401 | 404 | 500; error: string };

function formatStartTimeLabel(startTime: string, durationMinutes: number): string {
  const startMin = parseTimeToMinutes(startTime);
  if (startMin === null) return startTime;
  const endMin = startMin + Math.max(15, durationMinutes);
  return `${formatMinutes12h(startMin)} – ${formatMinutes12h(endMin)}`;
}

export async function loadVanDashboardData(
  slug: string,
  providedKey: string | null | undefined
): Promise<VanLoadResult> {
  const cleanSlug = slug.trim().toLowerCase();
  if (!SLUG_RE.test(cleanSlug)) {
    return { ok: false, status: 400, error: "Invalid business slug." };
  }

  const trimmedKey = (providedKey ?? "").trim();
  if (!trimmedKey) {
    return { ok: false, status: 401, error: "Missing van access key." };
  }

  try {
    const sb = getSupabaseAdmin();
    const { data: tenant, error: tenantError } = await sb
      .from("tenants")
      .select(
        "id, slug, business_name, owner_name, area, timezone, a2p_status, twilio_number, no_show_fee, gcal_refresh_token, van_access_token"
      )
      .eq("slug", cleanSlug)
      .maybeSingle();

    if (tenantError) {
      return { ok: false, status: 500, error: tenantError.message };
    }
    if (!tenant) {
      return { ok: false, status: 404, error: "Business not found." };
    }

    if (!timingSafeStringEqual(trimmedKey, tenant.van_access_token)) {
      return { ok: false, status: 401, error: "Invalid van access key." };
    }

    const todayYmd = getTodayYmdInTimeZone(tenant.timezone);

    const [bookingsRes, callsRes, waitlistRes] = await Promise.all([
      sb
        .from("bookings")
        .select(
          "id, booking_ref, policy_ref, status, owner_name, owner_phone, owner_email, street_address, zip, pet_name, breed, dog_size, coat_condition, coat_photo_url, route_day, scheduled_date, start_time, duration_minutes, estimate_low, estimate_high, matting_surcharge, card_last4, stripe_payment_method_id, policy_fee_amount, no_show_charged_at, created_at"
        )
        .eq("tenant_id", tenant.id)
        .order("scheduled_date", { ascending: true })
        .order("start_time", { ascending: true })
        .limit(60),
      sb
        .from("missed_calls")
        .select("id, caller_phone, dial_status, sms_sent, day1_email_sent, opt_out_blocked, created_at")
        .eq("tenant_id", tenant.id)
        .order("created_at", { ascending: false })
        .limit(30),
      sb
        .from("waitlist_leads")
        .select(
          "id, owner_name, owner_phone, owner_email, pet_name, breed, zip, coat_condition, coat_photo_url, status, notified_at, created_at"
        )
        .eq("tenant_id", tenant.id)
        .order("created_at", { ascending: false })
        .limit(40),
    ]);

    if (bookingsRes.error) {
      return { ok: false, status: 500, error: bookingsRes.error.message };
    }
    if (callsRes.error) {
      return { ok: false, status: 500, error: callsRes.error.message };
    }
    if (waitlistRes.error) {
      return { ok: false, status: 500, error: waitlistRes.error.message };
    }

    const bookings: VanBookingItem[] = (bookingsRes.data ?? []).map((b) => ({
      id: b.id,
      bookingRef: b.booking_ref,
      policyRef: b.policy_ref,
      status: b.status,
      ownerName: b.owner_name,
      ownerPhone: b.owner_phone,
      ownerEmail: b.owner_email,
      streetAddress: b.street_address,
      zip: b.zip,
      petName: b.pet_name,
      breed: b.breed,
      dogSize: b.dog_size,
      coatCondition: b.coat_condition,
      coatPhotoUrl: b.coat_photo_url,
      routeDay: b.route_day,
      scheduledDate: b.scheduled_date,
      startTime: b.start_time,
      timeLabel: formatStartTimeLabel(b.start_time, b.duration_minutes),
      durationMinutes: b.duration_minutes,
      estimateLow: b.estimate_low,
      estimateHigh: b.estimate_high,
      mattingSurcharge: b.matting_surcharge,
      cardLast4: b.card_last4,
      hasCardOnFile: Boolean(b.stripe_payment_method_id),
      policyFeeAmount: b.policy_fee_amount,
      noShowChargedAt: b.no_show_charged_at,
      createdAt: b.created_at,
    }));

    const missedCalls: VanMissedCallItem[] = (callsRes.data ?? []).map((c) => ({
      id: c.id,
      callerPhone: c.caller_phone,
      dialStatus: c.dial_status,
      smsSent: c.sms_sent,
      day1EmailSent: c.day1_email_sent,
      optOutBlocked: c.opt_out_blocked,
      createdAt: c.created_at,
    }));

    const waitlist: VanWaitlistItem[] = (waitlistRes.data ?? []).map((w) => ({
      id: w.id,
      ownerName: w.owner_name,
      ownerPhone: w.owner_phone,
      ownerEmail: w.owner_email,
      petName: w.pet_name,
      breed: w.breed,
      zip: w.zip,
      coatCondition: w.coat_condition,
      coatPhotoUrl: w.coat_photo_url,
      status: w.status,
      notifiedAt: w.notified_at,
      createdAt: w.created_at,
    }));

    const activeBookings = bookings.filter((b) => b.status !== "canceled");
    const estimatedRevenue = activeBookings
      .filter((b) => b.status === "confirmed" || b.status === "completed")
      .reduce((sum, b) => sum + b.estimateLow, 0);
    const noShowFeesProtected = bookings
      .filter((b) => b.status === "no_show_charged")
      .reduce((sum, b) => sum + (b.policyFeeAmount || tenant.no_show_fee || 50), 0);

    return {
      ok: true,
      data: {
        tenant: {
          id: tenant.id,
          slug: tenant.slug,
          businessName: tenant.business_name,
          ownerName: tenant.owner_name,
          area: tenant.area,
          timezone: tenant.timezone,
          a2pStatus: tenant.a2p_status,
          twilioNumber: tenant.twilio_number,
          noShowFee: tenant.no_show_fee,
          gcalConnected: Boolean(tenant.gcal_refresh_token),
          gcalConfigured: isGoogleCalendarConfigured(),
        },
        todayYmd,
        bookings,
        missedCalls,
        waitlist,
        stats: {
          totalBookings: activeBookings.length,
          upcomingCount: bookings.filter(
            (b) => b.status === "confirmed" && b.scheduledDate >= todayYmd
          ).length,
          completedCount: bookings.filter((b) => b.status === "completed").length,
          estimatedRevenue,
          missedCallsCaught: missedCalls.length,
          outOfZoneBlocked: waitlist.length,
          noShowFeesProtected,
        },
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load van companion.";
    return { ok: false, status: 500, error: message };
  }
}

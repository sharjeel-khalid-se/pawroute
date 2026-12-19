import { type NextRequest, NextResponse } from "next/server";
import { sanitizeZip } from "@/lib/domain";
import { getGoogleBusyIntervals } from "@/lib/gcal";
import { computeOpenSlots, getUpcomingServiceDates } from "@/lib/schedule";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const cleanSlug = slug.trim().toLowerCase();

    if (!/^[a-z0-9-]{1,64}$/.test(cleanSlug)) {
      return NextResponse.json({ ok: false, error: "Invalid business slug." }, { status: 400 });
    }

    const zip = sanitizeZip(req.nextUrl.searchParams.get("zip") ?? "");
    if (zip.length !== 5) {
      return NextResponse.json(
        { ok: false, error: "Please provide a valid 5-digit US zip code." },
        { status: 400 }
      );
    }

    const rawDuration = Number(req.nextUrl.searchParams.get("duration"));
    const durationMinutes =
      Number.isFinite(rawDuration) && rawDuration > 0
        ? Math.min(360, Math.max(30, Math.round(rawDuration)))
        : 90;

    const sb = getSupabaseAdmin();
    const { data: tenant, error: tenantError } = await sb
      .from("tenants")
      .select(
        "id, slug, business_name, area, timezone, pricing_json, tangled_fee, tangled_mins, matted_fee, matted_mins, no_show_fee, max_dogs_per_day, work_start_hour, work_end_hour, gcal_calendar_id, gcal_refresh_token"
      )
      .eq("slug", cleanSlug)
      .maybeSingle();

    if (tenantError) {
      return NextResponse.json({ ok: false, error: tenantError.message }, { status: 500 });
    }

    if (!tenant) {
      return NextResponse.json({ ok: false, error: "Business not found." }, { status: 404 });
    }

    const { data: zone, error: zoneError } = await sb
      .from("route_zones")
      .select("zip, city, service_day, window_label")
      .eq("tenant_id", tenant.id)
      .eq("zip", zip)
      .eq("active", true)
      .maybeSingle();

    if (zoneError) {
      return NextResponse.json({ ok: false, error: zoneError.message }, { status: 500 });
    }

    const publicTenant = {
      slug: tenant.slug,
      businessName: tenant.business_name,
      area: tenant.area,
      timezone: tenant.timezone,
    };

    const rules = {
      tangledFee: tenant.tangled_fee,
      tangledMins: tenant.tangled_mins,
      mattedFee: tenant.matted_fee,
      mattedMins: tenant.matted_mins,
      noShowFee: tenant.no_show_fee,
      maxDogsPerDay: tenant.max_dogs_per_day,
    };

    if (!zone) {
      return NextResponse.json({
        ok: true,
        inZone: false,
        waitlistAvailable: true,
        zip,
        tenant: publicTenant,
        pricing: tenant.pricing_json,
        rules,
        slots: [],
      });
    }

    const upcomingDates = getUpcomingServiceDates(zone.service_day, tenant.timezone, 4);
    const dateStrings = upcomingDates.map((d) => d.date);

    let bookings: Array<{
      scheduled_date: string;
      start_time: string;
      duration_minutes: number;
    }> = [];

    if (dateStrings.length > 0) {
      const { data: existingBookings, error: bookingsError } = await sb
        .from("bookings")
        .select("scheduled_date, start_time, duration_minutes")
        .eq("tenant_id", tenant.id)
        .eq("status", "confirmed")
        .in("scheduled_date", dateStrings);

      if (bookingsError) {
        return NextResponse.json({ ok: false, error: bookingsError.message }, { status: 500 });
      }
      bookings = existingBookings ?? [];
    }

    const busyIntervals =
      dateStrings.length > 0 && tenant.gcal_refresh_token
        ? await getGoogleBusyIntervals({
            refreshToken: tenant.gcal_refresh_token,
            calendarId: tenant.gcal_calendar_id,
            timeMinIso: new Date(Date.parse(`${dateStrings[0]}T00:00:00Z`) - 86_400_000).toISOString(),
            timeMaxIso: new Date(
              Date.parse(`${dateStrings[dateStrings.length - 1]}T23:59:59Z`) + 86_400_000
            ).toISOString(),
          })
        : [];

    const { dates, slots } = computeOpenSlots({
      serviceDay: zone.service_day,
      timeZone: tenant.timezone,
      windowLabel: zone.window_label,
      workStartHour: tenant.work_start_hour,
      workEndHour: tenant.work_end_hour,
      maxDogsPerDay: tenant.max_dogs_per_day,
      durationMinutes,
      bookings,
      busyIntervals,
      upcomingCount: 4,
    });

    return NextResponse.json({
      ok: true,
      inZone: true,
      waitlistAvailable: false,
      zip,
      durationMinutes,
      tenant: publicTenant,
      zone: {
        zip: zone.zip,
        city: zone.city,
        serviceDay: zone.service_day,
        windowLabel: zone.window_label,
      },
      pricing: tenant.pricing_json,
      rules,
      dates,
      slots,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to check availability.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

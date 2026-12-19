import { type NextRequest, NextResponse } from "next/server";
import { timingSafeStringEqual } from "@/lib/auth";
import { zonedDateTimeToUtc } from "@/lib/schedule";
import { getSupabaseAdmin } from "@/lib/supabase";

const SLUG_RE = /^[a-z0-9-]{1,64}$/;

function formatIcsUtc(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function escapeIcsText(raw: string): string {
  return raw
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function foldIcsLine(line: string): string {
  const chunks: string[] = [];
  let remaining = line;
  while (remaining.length > 72) {
    chunks.push(remaining.slice(0, 72));
    remaining = " " + remaining.slice(72);
  }
  chunks.push(remaining);
  return chunks.join("\r\n");
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const cleanSlug = slug.trim().toLowerCase();

  if (!SLUG_RE.test(cleanSlug)) {
    return NextResponse.json({ ok: false, error: "Invalid business slug." }, { status: 400 });
  }

  const key =
    req.nextUrl.searchParams.get("key")?.trim() ||
    req.headers.get("x-van-token")?.trim() ||
    "";

  if (!key) {
    return NextResponse.json({ ok: false, error: "Missing access key." }, { status: 401 });
  }

  try {
    const sb = getSupabaseAdmin();
    const { data: tenant, error: tenantError } = await sb
      .from("tenants")
      .select("id, slug, business_name, timezone, van_access_token")
      .eq("slug", cleanSlug)
      .maybeSingle();

    if (tenantError) {
      return NextResponse.json({ ok: false, error: tenantError.message }, { status: 500 });
    }
    if (!tenant) {
      return NextResponse.json({ ok: false, error: "Business not found." }, { status: 404 });
    }
    if (!timingSafeStringEqual(key, tenant.van_access_token)) {
      return NextResponse.json({ ok: false, error: "Invalid access key." }, { status: 401 });
    }

    const { data: bookings, error: bookingsError } = await sb
      .from("bookings")
      .select(
        "id, booking_ref, policy_ref, status, owner_name, owner_phone, street_address, zip, pet_name, breed, dog_size, coat_condition, coat_photo_url, scheduled_date, start_time, duration_minutes, estimate_low, estimate_high, created_at"
      )
      .eq("tenant_id", tenant.id)
      .in("status", ["confirmed", "completed"])
      .order("scheduled_date", { ascending: true })
      .order("start_time", { ascending: true })
      .limit(200);

    if (bookingsError) {
      return NextResponse.json({ ok: false, error: bookingsError.message }, { status: 500 });
    }

    const lines: string[] = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      `PRODID:-//PawRoute//${escapeIcsText(tenant.business_name)}//EN`,
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      `X-WR-CALNAME:${escapeIcsText(`${tenant.business_name} Van Route`)}`,
    ];

    for (const b of bookings ?? []) {
      const startDate = zonedDateTimeToUtc(b.scheduled_date, b.start_time, tenant.timezone);
      if (!startDate) continue;
      const endDate = new Date(
        startDate.getTime() + Math.max(15, Number(b.duration_minutes) || 90) * 60_000
      );
      const stamp = new Date(b.created_at || Date.now());

      const summary = `${b.pet_name} (${b.breed}, ${b.dog_size}) - $${b.estimate_low}-$${b.estimate_high}`;
      const location = `${b.street_address}, ${b.zip}`;
      const descParts = [
        `Owner: ${b.owner_name} (${b.owner_phone})`,
        `Coat: ${String(b.coat_condition).toUpperCase()} (${b.duration_minutes} min block)`,
        `Booking Ref: ${b.booking_ref} | Policy Ref: ${b.policy_ref}`,
      ];
      if (b.coat_photo_url) {
        descParts.push(`Coat Photo: ${b.coat_photo_url}`);
      }

      lines.push(
        "BEGIN:VEVENT",
        `UID:${b.id}@pawroute.app`,
        `DTSTAMP:${formatIcsUtc(stamp)}`,
        `DTSTART:${formatIcsUtc(startDate)}`,
        `DTEND:${formatIcsUtc(endDate)}`,
        foldIcsLine(`SUMMARY:${escapeIcsText(summary)}`),
        foldIcsLine(`LOCATION:${escapeIcsText(location)}`),
        foldIcsLine(`DESCRIPTION:${escapeIcsText(descParts.join("\n"))}`),
        "STATUS:CONFIRMED",
        "END:VEVENT"
      );
    }

    lines.push("END:VCALENDAR");

    return new Response(lines.join("\r\n") + "\r\n", {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `inline; filename="${tenant.slug}-van-route.ics"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to generate calendar feed.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

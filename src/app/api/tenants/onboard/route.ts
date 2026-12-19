import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getAppBaseUrl } from "@/lib/comms";
import { normalizeUsPhone, sanitizeZip, type PricingMap } from "@/lib/domain";
import { normalizeServiceDay, resolveTimeZone } from "@/lib/schedule";
import { getSupabaseAdmin } from "@/lib/supabase";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SLUG_RE = /^[a-z0-9-]{2,64}$/;

interface RawZoneInput {
  zip?: unknown;
  city?: unknown;
  serviceDay?: unknown;
  windowLabel?: unknown;
}

function cleanText(raw: unknown, maxLen: number): string {
  return typeof raw === "string" ? raw.trim().slice(0, maxLen) : "";
}

function slugify(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

function parseIntClamped(raw: unknown, fallback: number, min: number, max: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function buildPricingMap(raw: unknown): PricingMap {
  const obj =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, Record<string, unknown>>)
      : {};

  const parseTier = (
    tierKey: "small" | "medium" | "large",
    defaults: { low: number; high: number; mins: number }
  ) => {
    const t = obj[tierKey] ?? {};
    const low = parseIntClamped(t.low, defaults.low, 30, 500);
    const high = Math.max(low, parseIntClamped(t.high, defaults.high, 30, 600));
    const mins = parseIntClamped(t.mins, defaults.mins, 30, 240);
    return { low, high, mins };
  };

  return {
    small: parseTier("small", { low: 85, high: 105, mins: 75 }),
    medium: parseTier("medium", { low: 110, high: 135, mins: 90 }),
    large: parseTier("large", { low: 155, high: 205, mins: 120 }),
  };
}

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json({ ok: false, error: "Invalid JSON payload." }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body." }, { status: 400 });
  }

  const businessName = cleanText(body.businessName, 80);
  const ownerName = cleanText(body.ownerName, 60);
  const ownerEmail = cleanText(body.ownerEmail, 120);
  const ownerPhone = normalizeUsPhone(cleanText(body.ownerPhone, 32));
  const area = cleanText(body.area, 80);

  if (!businessName || !ownerName || !area) {
    return NextResponse.json(
      { ok: false, error: "Business name, owner name, and service area are required." },
      { status: 400 }
    );
  }
  if (!EMAIL_RE.test(ownerEmail)) {
    return NextResponse.json(
      { ok: false, error: "Please enter a valid owner email address." },
      { status: 400 }
    );
  }
  if (!ownerPhone) {
    return NextResponse.json(
      { ok: false, error: "Please enter a valid 10-digit US owner phone number." },
      { status: 400 }
    );
  }

  const requestedSlug = cleanText(body.slug, 64).toLowerCase();
  const baseSlug = requestedSlug ? slugify(requestedSlug) : slugify(businessName);
  if (!SLUG_RE.test(baseSlug)) {
    return NextResponse.json(
      { ok: false, error: "Please enter a valid URL slug (letters, numbers, hyphens)." },
      { status: 400 }
    );
  }

  const rawZones = Array.isArray(body.zones) ? (body.zones as RawZoneInput[]) : [];
  const normalizedZones: Array<{
    zip: string;
    city: string;
    service_day: string;
    window_label: string;
    active: boolean;
  }> = [];
  const seenZips = new Set<string>();

  for (const item of rawZones) {
    const zip = sanitizeZip(cleanText(item.zip, 10));
    const city = cleanText(item.city, 80);
    const serviceDay = normalizeServiceDay(cleanText(item.serviceDay, 20));
    const windowLabel = cleanText(item.windowLabel, 40) || "9:30 AM - 2:30 PM";

    if (zip.length !== 5 || !city || !serviceDay) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Each route zone needs a 5-digit zip code, city/neighborhood name, and weekday.",
        },
        { status: 400 }
      );
    }
    if (seenZips.has(zip)) continue;
    seenZips.add(zip);
    normalizedZones.push({
      zip,
      city,
      service_day: serviceDay,
      window_label: windowLabel,
      active: true,
    });
  }

  if (normalizedZones.length === 0) {
    return NextResponse.json(
      { ok: false, error: "Please add at least one 5-digit route zip code." },
      { status: 400 }
    );
  }

  const timezone = resolveTimeZone(cleanText(body.timezone, 50));
  const pricing = buildPricingMap(body.pricing);
  const tangledFee = parseIntClamped(body.tangledFee, 15, 0, 200);
  const tangledMins = parseIntClamped(body.tangledMins, 15, 0, 120);
  const mattedFee = parseIntClamped(body.mattedFee, 35, 0, 300);
  const mattedMins = parseIntClamped(body.mattedMins, 45, 0, 180);
  const noShowFee = parseIntClamped(body.noShowFee, 50, 15, 300);
  const maxDogsPerDay = parseIntClamped(body.maxDogsPerDay, 5, 1, 12);
  const workStartHour = parseIntClamped(body.workStartHour, 9, 6, 14);
  const workEndHour = Math.max(
    workStartHour + 2,
    parseIntClamped(body.workEndHour, 17, 12, 21)
  );
  const planTier = body.planTier === "standard_597" ? "standard_597" : "pilot_297";

  const rawTwilio = cleanText(body.twilioNumber, 32);
  const twilioNumber = rawTwilio ? normalizeUsPhone(rawTwilio) : null;
  if (rawTwilio && !twilioNumber) {
    return NextResponse.json(
      { ok: false, error: "Twilio number must be a valid 10-digit US phone number." },
      { status: 400 }
    );
  }

  try {
    const sb = getSupabaseAdmin();

    // Ensure unique slug (append 4-char suffix if caller did not specify a colliding custom slug)
    let finalSlug = baseSlug;
    const { data: existing } = await sb
      .from("tenants")
      .select("id")
      .eq("slug", finalSlug)
      .maybeSingle();

    if (existing) {
      if (requestedSlug) {
        return NextResponse.json(
          { ok: false, error: `The URL slug "${finalSlug}" is already taken.` },
          { status: 409 }
        );
      }
      finalSlug = `${baseSlug.slice(0, 42)}-${crypto.randomBytes(2).toString("hex")}`;
    }

    const vanAccessToken = crypto.randomBytes(16).toString("hex");

    const { data: tenant, error: insertError } = await sb
      .from("tenants")
      .insert({
        slug: finalSlug,
        business_name: businessName,
        owner_name: ownerName,
        owner_email: ownerEmail,
        owner_phone: ownerPhone,
        area,
        timezone,
        twilio_number: twilioNumber,
        a2p_status: "day1_email_fallback",
        pricing_json: pricing,
        tangled_fee: tangledFee,
        tangled_mins: tangledMins,
        matted_fee: mattedFee,
        matted_mins: mattedMins,
        no_show_fee: noShowFee,
        max_dogs_per_day: maxDogsPerDay,
        work_start_hour: workStartHour,
        work_end_hour: workEndHour,
        van_access_token: vanAccessToken,
        plan_tier: planTier,
      })
      .select("id, slug, business_name, owner_name, area, timezone, a2p_status, van_access_token")
      .single();

    if (insertError || !tenant) {
      return NextResponse.json(
        { ok: false, error: insertError?.message || "Could not create business." },
        { status: 500 }
      );
    }

    const zonesToInsert = normalizedZones.map((z) => ({
      ...z,
      tenant_id: tenant.id,
    }));

    const { error: zoneInsertError } = await sb.from("route_zones").insert(zonesToInsert);
    if (zoneInsertError) {
      await sb.from("tenants").delete().eq("id", tenant.id);
      return NextResponse.json({ ok: false, error: zoneInsertError.message }, { status: 500 });
    }

    const baseUrl = getAppBaseUrl(req);
    const bookingUrl = `${baseUrl}/book/${tenant.slug}`;
    const vanUrl = `${baseUrl}/van/${tenant.slug}?key=${tenant.van_access_token}`;
    const icsUrl = `${baseUrl}/api/tenants/${tenant.slug}/calendar.ics?key=${tenant.van_access_token}`;

    const forwardDigits = (twilioNumber || "+10000000000").replace(/^\+1/, "");
    const callForwardingCodes = {
      verizon: `*71${forwardDigits} (disable: *73)`,
      att: `*61*${forwardDigits}# and *67*${forwardDigits}#`,
      tmobile: `**61*1${forwardDigits}# and **67*1${forwardDigits}#`,
    };

    return NextResponse.json(
      {
        ok: true,
        tenant: {
          id: tenant.id,
          slug: tenant.slug,
          businessName: tenant.business_name,
          ownerName: tenant.owner_name,
          area: tenant.area,
          timezone: tenant.timezone,
          a2pStatus: tenant.a2p_status,
        },
        zonesCount: zonesToInsert.length,
        bookingUrl,
        vanUrl,
        icsUrl,
        vanAccessToken: tenant.van_access_token,
        callForwardingCodes,
      },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to complete onboarding.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { createSignedNoShowToken } from "@/lib/auth";
import {
  getAppBaseUrl,
  isTwilioConfigured,
  sendDay1Email,
  sendTwilioSms,
} from "@/lib/comms";
import {
  calculateEstimate,
  normalizeUsPhone,
  sanitizeZip,
  sha256,
  type CoatCondition,
  type DogSize,
  type PricingMap,
} from "@/lib/domain";
import { createGoogleCalendarEvent, getGoogleBusyIntervals } from "@/lib/gcal";
import { dispatchN8nWebhook } from "@/lib/n8n";
import { computeOpenSlots, formatMinutes24h, parseTimeToMinutes } from "@/lib/schedule";
import { getStripeClient, isStripeConfigured } from "@/lib/stripe";
import { getSupabaseAdmin } from "@/lib/supabase";

const VALID_SIZES: readonly DogSize[] = ["small", "medium", "large"];
const VALID_COATS: readonly CoatCondition[] = ["maintained", "tangled", "matted"];
const SLUG_RE = /^[a-z0-9-]{1,64}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function cleanString(value: unknown, maxLen: number): string {
  return typeof value === "string" ? value.trim().slice(0, maxLen) : "";
}

function validateCoatPhotoUrl(raw: unknown): { ok: true; url: string | null } | { ok: false } {
  if (raw === undefined || raw === null || raw === "") {
    return { ok: true, url: null };
  }
  if (typeof raw !== "string") {
    return { ok: false };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: true, url: null };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return { ok: false };
    }
    const supabaseRaw = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    if (supabaseRaw) {
      const supabaseOrigin = new URL(supabaseRaw.replace(/\/rest\/v1\/?$/, "")).origin;
      if (
        parsed.origin !== supabaseOrigin ||
        !parsed.pathname.startsWith("/storage/v1/object/public/coat-photos/")
      ) {
        return { ok: false };
      }
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return { ok: false };
  }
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

  const tenantSlug = cleanString(body.tenantSlug, 64).toLowerCase();
  if (!SLUG_RE.test(tenantSlug)) {
    return NextResponse.json({ ok: false, error: "Invalid business slug." }, { status: 400 });
  }

  const zip = sanitizeZip(cleanString(body.zip, 16));
  if (zip.length !== 5) {
    return NextResponse.json(
      { ok: false, error: "Please provide a valid 5-digit US zip code." },
      { status: 400 }
    );
  }

  const ownerName = cleanString(body.ownerName, 80);
  if (!ownerName) {
    return NextResponse.json({ ok: false, error: "Owner name is required." }, { status: 400 });
  }

  const ownerPhone = normalizeUsPhone(cleanString(body.ownerPhone, 32));
  if (!ownerPhone) {
    return NextResponse.json(
      { ok: false, error: "Please provide a valid 10-digit US phone number." },
      { status: 400 }
    );
  }

  const rawEmail = cleanString(body.ownerEmail, 120);
  if (rawEmail && !EMAIL_RE.test(rawEmail)) {
    return NextResponse.json({ ok: false, error: "Invalid email address." }, { status: 400 });
  }
  const ownerEmail = rawEmail || null;

  const petName = cleanString(body.petName, 60);
  const breed = cleanString(body.breed, 80);
  if (!petName || !breed) {
    return NextResponse.json(
      { ok: false, error: "Pet name and breed are required." },
      { status: 400 }
    );
  }

  const rawSize = cleanString(body.dogSize, 16).toLowerCase() as DogSize;
  if (!VALID_SIZES.includes(rawSize)) {
    return NextResponse.json(
      { ok: false, error: "dogSize must be small, medium, or large." },
      { status: 400 }
    );
  }

  const rawCoat = cleanString(body.coatCondition, 16).toLowerCase() as CoatCondition;
  if (!VALID_COATS.includes(rawCoat)) {
    return NextResponse.json(
      { ok: false, error: "coatCondition must be maintained, tangled, or matted." },
      { status: 400 }
    );
  }

  const photoCheck = validateCoatPhotoUrl(body.coatPhotoUrl);
  if (!photoCheck.ok) {
    return NextResponse.json(
      { ok: false, error: "Invalid coat photo URL. Please re-upload your photo." },
      { status: 400 }
    );
  }

  try {
    const sb = getSupabaseAdmin();
    const { data: tenant, error: tenantError } = await sb
      .from("tenants")
      .select(
        "id, slug, business_name, owner_name, owner_email, owner_phone, area, timezone, twilio_number, a2p_status, pricing_json, tangled_fee, tangled_mins, matted_fee, matted_mins, no_show_fee, max_dogs_per_day, work_start_hour, work_end_hour, gcal_calendar_id, gcal_refresh_token, van_access_token"
      )
      .eq("slug", tenantSlug)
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

    // Out-of-zone leads go straight to the neighborhood waitlist
    if (!zone) {
      const { data: waitlistRow, error: wlError } = await sb
        .from("waitlist_leads")
        .insert({
          tenant_id: tenant.id,
          owner_name: ownerName,
          owner_phone: ownerPhone,
          owner_email: ownerEmail,
          pet_name: petName,
          breed,
          zip,
          coat_condition: rawCoat,
          coat_photo_url: photoCheck.url,
          status: "waiting",
        })
        .select("id, zip, status, created_at")
        .single();

      if (wlError) {
        return NextResponse.json({ ok: false, error: wlError.message }, { status: 500 });
      }

      const appUrl = getAppBaseUrl(req);
      await Promise.allSettled([
        sendDay1Email({
          to: tenant.owner_email,
          subject: `Waitlist Lead Blocked Out-of-Zone Zip ${zip} (${petName})`,
          text: [
            `Hi ${tenant.owner_name},`,
            ``,
            `PawRoute blocked an out-of-radius inquiry so you skip a long drive:`,
            `- Owner: ${ownerName} (${ownerPhone})`,
            `- Pet: ${petName} (${breed}, ${rawSize}, coat: ${rawCoat})`,
            `- Zip: ${zip}`,
            ``,
            `View waitlist: ${appUrl}/van/${tenant.slug}?key=${tenant.van_access_token}`,
          ].join("\n"),
        }),
        dispatchN8nWebhook("waitlist-created", {
          tenantSlug: tenant.slug,
          businessName: tenant.business_name,
          waitlistId: waitlistRow.id,
          ownerName,
          ownerPhone,
          petName,
          breed,
          zip,
          coatCondition: rawCoat,
        }),
      ]);

      return NextResponse.json(
        {
          ok: true,
          status: "waitlisted",
          waitlistId: waitlistRow.id,
          zip: waitlistRow.zip,
          tenant: {
            slug: tenant.slug,
            businessName: tenant.business_name,
            area: tenant.area,
          },
          message: `Zip ${zip} is outside ${tenant.business_name}'s active route days. ${petName} has been added to our priority waitlist.`,
        },
        { status: 201 }
      );
    }

    // In-zone booking validation
    const streetAddress = cleanString(body.streetAddress, 160);
    if (streetAddress.length < 5) {
      return NextResponse.json(
        { ok: false, error: "Please provide a valid service street address." },
        { status: 400 }
      );
    }

    if (body.policyAccepted !== true) {
      return NextResponse.json(
        { ok: false, error: "You must accept the 24-hour cancellation policy to book." },
        { status: 400 }
      );
    }

    const scheduledDate = cleanString(body.scheduledDate, 10);
    if (!DATE_RE.test(scheduledDate)) {
      return NextResponse.json(
        { ok: false, error: "Please select a valid appointment date (YYYY-MM-DD)." },
        { status: 400 }
      );
    }

    const startMin = parseTimeToMinutes(cleanString(body.startTime, 16));
    if (startMin === null) {
      return NextResponse.json(
        { ok: false, error: "Please select a valid appointment start time." },
        { status: 400 }
      );
    }
    const startTime = formatMinutes24h(startMin);

    // Recompute quote and duration server-side (never trust client totals)
    const estimate = calculateEstimate(
      tenant.pricing_json as PricingMap,
      {
        tangledFee: tenant.tangled_fee,
        tangledMins: tenant.tangled_mins,
        mattedFee: tenant.matted_fee,
        mattedMins: tenant.matted_mins,
      },
      rawSize,
      rawCoat
    );

    const { data: dayBookings, error: bookingsError } = await sb
      .from("bookings")
      .select("scheduled_date, start_time, duration_minutes")
      .eq("tenant_id", tenant.id)
      .eq("status", "confirmed")
      .eq("scheduled_date", scheduledDate);

    if (bookingsError) {
      return NextResponse.json({ ok: false, error: bookingsError.message }, { status: 500 });
    }

    const busyIntervals = tenant.gcal_refresh_token
      ? await getGoogleBusyIntervals({
          refreshToken: tenant.gcal_refresh_token,
          calendarId: tenant.gcal_calendar_id,
          timeMinIso: new Date(Date.parse(`${scheduledDate}T00:00:00Z`) - 86_400_000).toISOString(),
          timeMaxIso: new Date(Date.parse(`${scheduledDate}T23:59:59Z`) + 86_400_000).toISOString(),
        })
      : [];

    const { slots } = computeOpenSlots({
      serviceDay: zone.service_day,
      timeZone: tenant.timezone,
      windowLabel: zone.window_label,
      workStartHour: tenant.work_start_hour,
      workEndHour: tenant.work_end_hour,
      maxDogsPerDay: tenant.max_dogs_per_day,
      durationMinutes: estimate.durationMinutes,
      bookings: dayBookings ?? [],
      busyIntervals,
      upcomingCount: 4,
    });

    const matchedSlot = slots.find(
      (s) => s.date === scheduledDate && s.startTime === startTime
    );

    if (!matchedSlot) {
      return NextResponse.json(
        {
          ok: false,
          error: "That time slot is no longer available. Please pick another open slot.",
        },
        { status: 409 }
      );
    }

    // Optional until Stripe keys are added; when provided, always verify server-side
    const stripeSetupIntentId = cleanString(body.stripeSetupIntentId, 128);
    const suppliedCustomerId = cleanString(body.stripeCustomerId, 128);
    let stripeCustomerId: string | null = null;
    let verifiedSetupIntentId: string | null = null;
    let stripePaymentMethodId: string | null = null;
    let cardLast4: string | null = null;

    if (stripeSetupIntentId) {
      if (!isStripeConfigured()) {
        return NextResponse.json(
          {
            ok: false,
            configured: false,
            error: "Stripe is not configured yet. Add STRIPE_SECRET_KEY to .env.local.",
          },
          { status: 503 }
        );
      }

      const stripe = getStripeClient();
      const setupIntent = await stripe.setupIntents.retrieve(stripeSetupIntentId, {
        expand: ["payment_method"],
      });

      if (setupIntent.status !== "succeeded") {
        return NextResponse.json(
          {
            ok: false,
            error: "Card-on-file verification is incomplete. Please confirm your card again.",
          },
          { status: 400 }
        );
      }

      const siCustomerId =
        typeof setupIntent.customer === "string"
          ? setupIntent.customer
          : setupIntent.customer?.id ?? null;

      if (!siCustomerId || (suppliedCustomerId && suppliedCustomerId !== siCustomerId)) {
        return NextResponse.json(
          { ok: false, error: "Card setup does not match customer record." },
          { status: 400 }
        );
      }

      if (setupIntent.metadata?.tenantSlug && setupIntent.metadata.tenantSlug !== tenant.slug) {
        return NextResponse.json(
          { ok: false, error: "Card setup does not match this business." },
          { status: 400 }
        );
      }

      const pm = setupIntent.payment_method;
      stripeCustomerId = siCustomerId;
      verifiedSetupIntentId = setupIntent.id;
      stripePaymentMethodId = typeof pm === "string" ? pm : pm?.id ?? null;
      cardLast4 = typeof pm === "object" && pm !== null ? pm.card?.last4 ?? null : null;
    }

    const canonicalPolicyText =
      cleanString(body.policyText, 1200) ||
      `I agree to ${tenant.business_name}'s 24-hour cancellation and driveway no-show policy ($${tenant.no_show_fee} fee).`;
    const policyTextHash = sha256(canonicalPolicyText);
    const forwardedFor = req.headers.get("x-forwarded-for");
    const policyIp =
      forwardedFor?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip")?.trim() ||
      "unknown";
    const policyUserAgent = (req.headers.get("user-agent") ?? "").slice(0, 300) || null;
    const policyAcceptedAt = new Date().toISOString();

    const bookingRef = `BK-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const policyRef = `POL-${zip}-${crypto.randomInt(1000, 9999)}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;

    const { data: booking, error: insertError } = await sb
      .from("bookings")
      .insert({
        tenant_id: tenant.id,
        booking_ref: bookingRef,
        policy_ref: policyRef,
        status: "confirmed",
        owner_name: ownerName,
        owner_phone: ownerPhone,
        owner_email: ownerEmail,
        street_address: streetAddress,
        zip,
        pet_name: petName,
        breed,
        dog_size: rawSize,
        coat_condition: rawCoat,
        coat_photo_url: photoCheck.url,
        route_day: zone.service_day,
        scheduled_date: scheduledDate,
        start_time: startTime,
        duration_minutes: estimate.durationMinutes,
        estimate_low: estimate.low,
        estimate_high: estimate.high,
        matting_surcharge: estimate.surcharge,
        stripe_customer_id: stripeCustomerId,
        stripe_setup_intent_id: verifiedSetupIntentId,
        stripe_payment_method_id: stripePaymentMethodId,
        card_last4: cardLast4,
        policy_fee_amount: tenant.no_show_fee,
        policy_accepted_at: policyAcceptedAt,
        policy_ip: policyIp,
        policy_user_agent: policyUserAgent,
        policy_text_hash: policyTextHash,
      })
      .select(
        "id, booking_ref, policy_ref, status, owner_name, owner_phone, owner_email, street_address, zip, pet_name, breed, dog_size, coat_condition, coat_photo_url, route_day, scheduled_date, start_time, duration_minutes, estimate_low, estimate_high, matting_surcharge, card_last4, policy_fee_amount, policy_accepted_at, policy_text_hash, created_at"
      )
      .single();

    if (insertError || !booking) {
      return NextResponse.json(
        { ok: false, error: insertError?.message || "Failed to save booking." },
        { status: 500 }
      );
    }

    const appUrl = getAppBaseUrl(req);
    const { exp, sig } = createSignedNoShowToken(booking.id);
    const noShowActionUrl = `${appUrl}/action/no-show/${booking.id}?exp=${encodeURIComponent(
      exp
    )}&sig=${encodeURIComponent(sig)}`;
    const vanDashboardUrl = `${appUrl}/van/${tenant.slug}?key=${encodeURIComponent(
      tenant.van_access_token
    )}`;

    const calSummary = `${petName} (${breed}, ${rawSize}) - $${estimate.low}-$${estimate.high}`;
    const calDescription = [
      `Owner: ${ownerName} (${ownerPhone})`,
      `Coat: ${rawCoat.toUpperCase()} (${estimate.durationMinutes} min block)`,
      photoCheck.url ? `Coat Photo: ${photoCheck.url}` : null,
      `Booking Ref: ${booking.booking_ref} | Policy Ref: ${booking.policy_ref}`,
      cardLast4 ? `Card on File: **** ${cardLast4}` : "Card on File: Not connected",
      `1-Click No-Show ($${tenant.no_show_fee}): ${noShowActionUrl}`,
    ]
      .filter(Boolean)
      .join("\n");

    const gcalResult = await createGoogleCalendarEvent({
      refreshToken: tenant.gcal_refresh_token,
      calendarId: tenant.gcal_calendar_id,
      timeZone: tenant.timezone,
      scheduledDate,
      startTime,
      durationMinutes: estimate.durationMinutes,
      summary: calSummary,
      location: `${streetAddress}, ${zip}`,
      description: calDescription,
    });

    if (gcalResult.created && gcalResult.eventId) {
      await sb
        .from("bookings")
        .update({ gcal_event_id: gcalResult.eventId })
        .eq("id", booking.id);
    }

    // Check opt-out before sending client SMS confirmation (only when explicit SMS opt-in checked)
    let clientSmsSent = false;
    if (
      body.smsConsent === true &&
      tenant.a2p_status === "approved" &&
      isTwilioConfigured() &&
      tenant.twilio_number
    ) {
      const { data: optedOut } = await sb
        .from("opt_outs")
        .select("phone")
        .eq("phone", ownerPhone)
        .maybeSingle();

      if (!optedOut) {
        const confirmSms = `${tenant.business_name}: ${petName}'s spot is confirmed for ${matchedSlot.dateLabel} at ${matchedSlot.label} (${streetAddress}). Est: $${estimate.low}-$${estimate.high}. Cancel >=24h prior to avoid $${tenant.no_show_fee} fee. Ref: ${booking.booking_ref} (Reply STOP to opt out)`;
        const smsRes = await sendTwilioSms({
          to: ownerPhone,
          from: tenant.twilio_number,
          body: confirmSms,
        });
        clientSmsSent = smsRes.sent;
        await sb.from("sms_logs").insert({
          tenant_id: tenant.id,
          direction: "outbound",
          to_phone: ownerPhone,
          from_phone: tenant.twilio_number,
          body: confirmSms,
          channel: "twilio",
          provider_sid: smsRes.sid,
        });
      }
    }

    const groomerEmailPromise = sendDay1Email({
      to: tenant.owner_email,
      subject: `NEW BOOKING: ${petName} (${breed}) · ${matchedSlot.dateLabel} ${matchedSlot.label}`,
      text: [
        `Hi ${tenant.owner_name},`,
        ``,
        `New qualified booking locked for ${tenant.business_name}:`,
        `- Pet: ${petName} (${breed}, ${rawSize})`,
        `- Coat: ${rawCoat.toUpperCase()} (${estimate.durationMinutes} min · $${estimate.low}-$${estimate.high})`,
        photoCheck.url ? `- Coat Photo: ${photoCheck.url}` : `- Coat Photo: Not attached`,
        `- Route: ${zone.service_day} (${zone.city}, ${zip}) — ${matchedSlot.dateLabel} at ${matchedSlot.label}`,
        `- Address: ${streetAddress}, ${zip}`,
        `- Owner: ${ownerName} (${ownerPhone})`,
        `- 24h Policy: SIGNED (${booking.policy_ref})${cardLast4 ? ` · Card **** ${cardLast4}` : ""}`,
        ``,
        `Open Van Companion: ${vanDashboardUrl}`,
        `1-Click No-Show ($${tenant.no_show_fee}) if absent: ${noShowActionUrl}`,
      ].join("\n"),
    });

    const clientEmailPromise = ownerEmail
      ? sendDay1Email({
          to: ownerEmail,
          subject: `${tenant.business_name} Booking Confirmed for ${petName} (${matchedSlot.dateLabel})`,
          text: [
            `Hi ${ownerName},`,
            ``,
            `${petName}'s mobile grooming appointment with ${tenant.business_name} is confirmed!`,
            `- Date & Window: ${matchedSlot.dateLabel} · ${matchedSlot.label} - ${matchedSlot.endLabel}`,
            `- Address: ${streetAddress}, ${zip}`,
            `- Estimate: $${estimate.low}-$${estimate.high} (${estimate.durationMinutes} min, ${rawCoat} coat)`,
            `- Booking Ref: ${booking.booking_ref}`,
            `- Cancellation Policy Ref: ${booking.policy_ref} (please give 24h notice to avoid the $${tenant.no_show_fee} fee).`,
          ].join("\n"),
        })
      : Promise.resolve({ sent: false, messageId: null });

    const n8nPromise = dispatchN8nWebhook("booking-created", {
      tenantSlug: tenant.slug,
      businessName: tenant.business_name,
      bookingId: booking.id,
      bookingRef: booking.booking_ref,
      policyRef: booking.policy_ref,
      scheduledDate,
      startTime,
      durationMinutes: estimate.durationMinutes,
      estimateLow: estimate.low,
      estimateHigh: estimate.high,
      petName,
      breed,
      coatCondition: rawCoat,
      coatPhotoUrl: photoCheck.url,
      ownerName,
      ownerPhone,
      streetAddress,
      zip,
      gcalEventId: gcalResult.eventId,
      noShowActionUrl,
    });

    const [groomerMailRes, clientMailRes, n8nRes] = await Promise.allSettled([
      groomerEmailPromise,
      clientEmailPromise,
      n8nPromise,
    ]);

    return NextResponse.json(
      {
        ok: true,
        status: "confirmed",
        tenant: {
          slug: tenant.slug,
          businessName: tenant.business_name,
          area: tenant.area,
        },
        zone: {
          zip: zone.zip,
          city: zone.city,
          serviceDay: zone.service_day,
          windowLabel: zone.window_label,
        },
        estimate,
        slot: matchedSlot,
        gcalSynced: gcalResult.created,
        gcalEventId: gcalResult.eventId,
        notifications: {
          clientSmsSent,
          groomerEmailSent:
            groomerMailRes.status === "fulfilled" ? groomerMailRes.value.sent : false,
          clientEmailSent:
            clientMailRes.status === "fulfilled" ? clientMailRes.value.sent : false,
          n8nForwarded: n8nRes.status === "fulfilled" ? n8nRes.value.sent : false,
        },
        booking: {
          ...booking,
          gcal_event_id: gcalResult.eventId,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create booking.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

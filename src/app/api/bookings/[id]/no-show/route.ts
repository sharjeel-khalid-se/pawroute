import { type NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import {
  isOperatorAuthorized,
  timingSafeStringEqual,
  verifySignedNoShowToken,
} from "@/lib/auth";
import { isTwilioConfigured, sendDay1Email, sendTwilioSms } from "@/lib/comms";
import { dispatchN8nWebhook } from "@/lib/n8n";
import { getStripeClient, isStripeConfigured } from "@/lib/stripe";
import { getSupabaseAdmin } from "@/lib/supabase";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function buildNeutralReceipt(params: {
  businessName: string;
  ownerName: string;
  petName: string;
  policyRef: string;
  scheduledDate: string;
  feeAmount: number;
  cardLast4: string | null;
  paymentLinkUrl?: string;
}): string {
  const cardLabel = params.cardLast4 ? `ending in ${params.cardLast4}` : "on file";
  if (params.paymentLinkUrl) {
    return `Automated Policy Notice from ${params.businessName}: Hi ${params.ownerName}, per the 24-hour cancellation & driveway no-show policy signed on file (Ref: ${params.policyRef}), your bank requires verification for the $${params.feeAmount.toFixed(2)} fee for ${params.petName}'s reserved slot on ${params.scheduledDate}. Please complete payment securely here: ${params.paymentLinkUrl} — reply anytime to rebook on our next route day.`;
  }
  return `Automated Policy Notice from ${params.businessName}: Hi ${params.ownerName}, per the 24-hour cancellation & driveway no-show policy signed on file (Ref: ${params.policyRef}), your card ${cardLabel} has been charged $${params.feeAmount.toFixed(2)} for ${params.petName}'s reserved van slot on ${params.scheduledDate}. Reply anytime if you'd like to rebook on our next route day.`;
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ ok: false, error: "Invalid booking ID." }, { status: 400 });
  }

  let body: Record<string, unknown> = {};
  try {
    const rawText = await req.text();
    if (rawText.trim()) {
      const parsed: unknown = JSON.parse(rawText);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        body = parsed as Record<string, unknown>;
      }
    }
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body." }, { status: 400 });
  }

  try {
    const sb = getSupabaseAdmin();
    const { data: booking, error: bookingError } = await sb
      .from("bookings")
      .select(
        "id, tenant_id, booking_ref, policy_ref, status, owner_name, owner_phone, owner_email, pet_name, scheduled_date, policy_fee_amount, stripe_customer_id, stripe_payment_method_id, card_last4, no_show_payment_intent_id, no_show_charged_at"
      )
      .eq("id", id)
      .maybeSingle();

    if (bookingError) {
      return NextResponse.json({ ok: false, error: bookingError.message }, { status: 500 });
    }
    if (!booking) {
      return NextResponse.json({ ok: false, error: "Booking not found." }, { status: 404 });
    }

    const { data: tenant, error: tenantError } = await sb
      .from("tenants")
      .select("id, slug, business_name, owner_email, twilio_number, a2p_status, no_show_fee, van_access_token")
      .eq("id", booking.tenant_id)
      .single();

    if (tenantError || !tenant) {
      return NextResponse.json({ ok: false, error: "Tenant not found." }, { status: 404 });
    }

    // Authorize via van_access_token, signed HMAC link, or operator passcode
    const suppliedVanToken =
      req.headers.get("x-van-token")?.trim() ||
      req.nextUrl.searchParams.get("key")?.trim() ||
      (typeof body.token === "string" ? body.token.trim() : "");

    const suppliedExp =
      req.nextUrl.searchParams.get("exp") ||
      (typeof body.exp === "string" ? body.exp : undefined);
    const suppliedSig =
      req.nextUrl.searchParams.get("sig") ||
      (typeof body.sig === "string" ? body.sig : undefined);
    const operatorPasscode = req.headers.get("x-operator-passcode");

    const hasValidVanToken =
      Boolean(suppliedVanToken) &&
      timingSafeStringEqual(suppliedVanToken, tenant.van_access_token);
    const hasValidHmac = verifySignedNoShowToken(booking.id, suppliedExp, suppliedSig);
    const hasValidOperator = isOperatorAuthorized(operatorPasscode);

    if (!hasValidVanToken && !hasValidHmac && !hasValidOperator) {
      return NextResponse.json(
        { ok: false, error: "Unauthorized. Valid van key or signed action link required." },
        { status: 401 }
      );
    }

    if (booking.no_show_payment_intent_id || booking.status === "no_show_charged") {
      return NextResponse.json(
        { ok: false, error: "No-show fee has already been charged for this booking." },
        { status: 409 }
      );
    }

    if (booking.status === "canceled") {
      return NextResponse.json(
        { ok: false, error: "Booking is already canceled." },
        { status: 409 }
      );
    }

    if (!booking.stripe_customer_id || !booking.stripe_payment_method_id) {
      return NextResponse.json(
        { ok: false, error: "No verified card on file for this booking." },
        { status: 400 }
      );
    }

    if (!isStripeConfigured()) {
      return NextResponse.json(
        {
          ok: false,
          configured: false,
          error:
            "Stripe is not configured yet. Add STRIPE_SECRET_KEY (sk_test_... or sk_live_...) to .env.local.",
        },
        { status: 503 }
      );
    }

    const feeAmount =
      Number(booking.policy_fee_amount) > 0
        ? Number(booking.policy_fee_amount)
        : Number(tenant.no_show_fee) || 50;

    const stripe = getStripeClient();
    let paymentIntent: Stripe.PaymentIntent;

    try {
      paymentIntent = await stripe.paymentIntents.create(
        {
          amount: Math.round(feeAmount * 100),
          currency: "usd",
          customer: booking.stripe_customer_id,
          payment_method: booking.stripe_payment_method_id,
          off_session: true,
          confirm: true,
          description: `${tenant.business_name} - 24h Cancellation / No-Show Fee (${booking.policy_ref})`,
          metadata: {
            bookingId: booking.id,
            bookingRef: booking.booking_ref,
            policyRef: booking.policy_ref,
            tenantSlug: tenant.slug,
          },
        },
        { idempotencyKey: `no-show-${booking.id}` }
      );
    } catch (stripeErr) {
      if (
        stripeErr instanceof Stripe.errors.StripeCardError &&
        stripeErr.code === "authentication_required"
      ) {
        const paymentLink = await stripe.paymentLinks.create({
          line_items: [
            {
              price_data: {
                currency: "usd",
                product_data: {
                  name: `${tenant.business_name} — 24h Cancellation / No-Show Fee`,
                  description: `Policy Ref: ${booking.policy_ref} (${booking.pet_name}, ${booking.scheduled_date})`,
                },
                unit_amount: Math.round(feeAmount * 100),
              },
              quantity: 1,
            },
          ],
          metadata: {
            bookingId: booking.id,
            bookingRef: booking.booking_ref,
            policyRef: booking.policy_ref,
            reason: "no_show_authentication_required",
          },
        });

        const receiptMessage = buildNeutralReceipt({
          businessName: tenant.business_name,
          ownerName: booking.owner_name,
          petName: booking.pet_name,
          policyRef: booking.policy_ref,
          scheduledDate: booking.scheduled_date,
          feeAmount,
          cardLast4: booking.card_last4,
          paymentLinkUrl: paymentLink.url,
        });

        return NextResponse.json(
          {
            ok: true,
            status: "action_required",
            amount: feeAmount,
            paymentLinkUrl: paymentLink.url,
            receiptMessage,
          },
          { status: 202 }
        );
      }

      const message =
        stripeErr instanceof Error ? stripeErr.message : "Stripe charge failed.";
      return NextResponse.json({ ok: false, error: message }, { status: 402 });
    }

    const chargedAt = new Date().toISOString();
    const { data: updated, error: updateError } = await sb
      .from("bookings")
      .update({
        status: "no_show_charged",
        no_show_payment_intent_id: paymentIntent.id,
        no_show_charged_at: chargedAt,
      })
      .eq("id", booking.id)
      .is("no_show_payment_intent_id", null)
      .select("id, booking_ref, policy_ref, status, no_show_payment_intent_id, no_show_charged_at")
      .maybeSingle();

    if (updateError) {
      return NextResponse.json({ ok: false, error: updateError.message }, { status: 500 });
    }
    if (!updated) {
      return NextResponse.json(
        { ok: false, error: "No-show fee has already been recorded." },
        { status: 409 }
      );
    }

    const receiptMessage = buildNeutralReceipt({
      businessName: tenant.business_name,
      ownerName: booking.owner_name,
      petName: booking.pet_name,
      policyRef: booking.policy_ref,
      scheduledDate: booking.scheduled_date,
      feeAmount,
      cardLast4: booking.card_last4,
    });

    // Dispatch neutral policy receipt via SMS (when A2P approved & not opted out), email, and n8n
    let clientSmsSent = false;
    if (
      tenant.a2p_status === "approved" &&
      isTwilioConfigured() &&
      tenant.twilio_number
    ) {
      const { data: optedOut } = await sb
        .from("opt_outs")
        .select("phone")
        .eq("phone", booking.owner_phone)
        .maybeSingle();

      if (!optedOut) {
        const smsRes = await sendTwilioSms({
          to: booking.owner_phone,
          from: tenant.twilio_number,
          body: `${receiptMessage} (Reply STOP to opt out)`,
        });
        clientSmsSent = smsRes.sent;
        await sb.from("sms_logs").insert({
          tenant_id: tenant.id,
          direction: "outbound",
          to_phone: booking.owner_phone,
          from_phone: tenant.twilio_number,
          body: receiptMessage,
          channel: "twilio",
          provider_sid: smsRes.sid,
        });
      }
    }

    await Promise.allSettled([
      booking.owner_email
        ? sendDay1Email({
            to: booking.owner_email,
            subject: `${tenant.business_name} Policy Notice (${booking.policy_ref})`,
            text: receiptMessage,
          })
        : Promise.resolve(),
      sendDay1Email({
        to: tenant.owner_email,
        subject: `No-Show Fee Charged ($${feeAmount}) — ${booking.pet_name}`,
        text: receiptMessage,
      }),
      dispatchN8nWebhook("no-show", {
        tenantSlug: tenant.slug,
        businessName: tenant.business_name,
        bookingId: updated.id,
        bookingRef: updated.booking_ref,
        policyRef: updated.policy_ref,
        paymentIntentId: paymentIntent.id,
        amount: feeAmount,
        ownerPhone: booking.owner_phone,
        receiptMessage,
      }),
    ]);

    return NextResponse.json({
      ok: true,
      status: "no_show_charged",
      bookingId: updated.id,
      bookingRef: updated.booking_ref,
      policyRef: updated.policy_ref,
      paymentIntentId: paymentIntent.id,
      amount: feeAmount,
      cardLast4: booking.card_last4,
      chargedAt,
      clientSmsSent,
      receiptMessage,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to process no-show fee.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

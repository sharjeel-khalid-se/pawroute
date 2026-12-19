import { NextResponse } from "next/server";
import { normalizeUsPhone } from "@/lib/domain";
import { getStripeClient, isStripeConfigured } from "@/lib/stripe";
import { getSupabaseAdmin } from "@/lib/supabase";

const SLUG_RE = /^[a-z0-9-]{1,64}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function cleanString(value: unknown, maxLen: number): string {
  return typeof value === "string" ? value.trim().slice(0, maxLen) : "";
}

export async function POST(req: Request) {
  if (!isStripeConfigured()) {
    return NextResponse.json(
      {
        ok: false,
        configured: false,
        error:
          "Stripe is not configured yet. Add STRIPE_SECRET_KEY and NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY to .env.local.",
      },
      { status: 503 }
    );
  }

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

  try {
    const sb = getSupabaseAdmin();
    const { data: tenant, error: tenantError } = await sb
      .from("tenants")
      .select("id, slug, business_name, no_show_fee")
      .eq("slug", tenantSlug)
      .maybeSingle();

    if (tenantError) {
      return NextResponse.json({ ok: false, error: tenantError.message }, { status: 500 });
    }
    if (!tenant) {
      return NextResponse.json({ ok: false, error: "Business not found." }, { status: 404 });
    }

    const stripe = getStripeClient();
    const customer = await stripe.customers.create({
      name: ownerName,
      phone: ownerPhone,
      email: rawEmail || undefined,
      metadata: {
        tenantId: tenant.id,
        tenantSlug: tenant.slug,
        businessName: tenant.business_name,
      },
    });

    const setupIntent = await stripe.setupIntents.create({
      customer: customer.id,
      allowed_payment_method_types: ["card"],
      usage: "off_session",
      metadata: {
        tenantId: tenant.id,
        tenantSlug: tenant.slug,
        noShowFee: String(tenant.no_show_fee),
      },
    });

    return NextResponse.json({
      ok: true,
      configured: true,
      clientSecret: setupIntent.client_secret,
      customerId: customer.id,
      setupIntentId: setupIntent.id,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to initialize card-on-file setup.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

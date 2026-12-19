import { type NextRequest, NextResponse } from "next/server";
import { isStripeConfigured } from "@/lib/stripe";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const cleanSlug = slug.trim().toLowerCase();

    if (!/^[a-z0-9-]{1,64}$/.test(cleanSlug)) {
      return NextResponse.json({ ok: false, error: "Invalid business slug." }, { status: 400 });
    }

    const sb = getSupabaseAdmin();
    const { data: tenant, error: tenantError } = await sb
      .from("tenants")
      .select(
        "id, slug, business_name, area, timezone, pricing_json, tangled_fee, tangled_mins, matted_fee, matted_mins, no_show_fee, max_dogs_per_day"
      )
      .eq("slug", cleanSlug)
      .maybeSingle();

    if (tenantError) {
      return NextResponse.json({ ok: false, error: tenantError.message }, { status: 500 });
    }
    if (!tenant) {
      return NextResponse.json({ ok: false, error: "Business not found." }, { status: 404 });
    }

    const { data: zones, error: zonesError } = await sb
      .from("route_zones")
      .select("zip, city, service_day, window_label")
      .eq("tenant_id", tenant.id)
      .eq("active", true)
      .order("service_day", { ascending: true })
      .order("zip", { ascending: true });

    if (zonesError) {
      return NextResponse.json({ ok: false, error: zonesError.message }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      tenant: {
        slug: tenant.slug,
        businessName: tenant.business_name,
        area: tenant.area,
        timezone: tenant.timezone,
        pricing: tenant.pricing_json,
        rules: {
          tangledFee: tenant.tangled_fee,
          tangledMins: tenant.tangled_mins,
          mattedFee: tenant.matted_fee,
          mattedMins: tenant.matted_mins,
          noShowFee: tenant.no_show_fee,
          maxDogsPerDay: tenant.max_dogs_per_day,
        },
        stripeEnabled: Boolean(
          isStripeConfigured() && process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim()
        ),
        zones: (zones ?? []).map((z) => ({
          zip: z.zip,
          city: z.city,
          serviceDay: z.service_day,
          windowLabel: z.window_label,
        })),
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load business profile.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

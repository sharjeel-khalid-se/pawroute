import { Suspense } from "react";
import { notFound } from "next/navigation";
import { BookingClient, type PublicTenantProfile } from "@/components/BookingClient";
import type { DogSize } from "@/lib/domain";
import { getSupabaseAdmin } from "@/lib/supabase";

function pickFirst(value: string | string[] | undefined): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value[0] ?? "";
  return "";
}

async function BookingPageLoader({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  const cleanSlug = slug.trim().toLowerCase();

  if (!/^[a-z0-9-]{1,64}$/.test(cleanSlug)) {
    notFound();
  }

  const sb = getSupabaseAdmin();
  const { data: tenant } = await sb
    .from("tenants")
    .select(
      "id, slug, business_name, area, timezone, pricing_json, tangled_fee, tangled_mins, matted_fee, matted_mins, no_show_fee, max_dogs_per_day"
    )
    .eq("slug", cleanSlug)
    .maybeSingle();

  if (!tenant) {
    notFound();
  }

  const { data: zones } = await sb
    .from("route_zones")
    .select("zip, city, service_day, window_label")
    .eq("tenant_id", tenant.id)
    .eq("active", true)
    .order("service_day", { ascending: true })
    .order("zip", { ascending: true });

  const profile: PublicTenantProfile = {
    slug: tenant.slug,
    businessName: tenant.business_name,
    area: tenant.area,
    timezone: tenant.timezone,
    pricing: tenant.pricing_json as Record<DogSize, { low: number; high: number; mins: number }>,
    rules: {
      tangledFee: tenant.tangled_fee,
      tangledMins: tenant.tangled_mins,
      mattedFee: tenant.matted_fee,
      mattedMins: tenant.matted_mins,
      noShowFee: tenant.no_show_fee,
      maxDogsPerDay: tenant.max_dogs_per_day,
    },
    zones: (zones ?? []).map((z) => ({
      zip: z.zip,
      city: z.city,
      serviceDay: z.service_day,
      windowLabel: z.window_label,
    })),
  };

  const stripePublishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim() || "";

  return (
    <BookingClient
      tenant={profile}
      initialPhone={pickFirst(query.phone).slice(0, 32)}
      initialZip={pickFirst(query.zip).slice(0, 10)}
      stripePublishableKey={stripePublishableKey}
    />
  );
}

function BookingFallback() {
  return (
    <div className="min-h-screen bg-[#faf8f4] flex items-center justify-center p-6">
      <div className="rounded-2xl border border-[#e6e0d5] bg-white px-6 py-4 text-sm font-medium text-[#1b4332] shadow-xs">
        Loading booking page...
      </div>
    </div>
  );
}

export default function BookPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<BookingFallback />}>
      <BookingPageLoader params={params} searchParams={searchParams} />
    </Suspense>
  );
}

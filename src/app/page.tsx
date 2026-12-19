import { Suspense } from "react";
import { HomeOfferDemo } from "@/components/HomeOfferDemo";
import { OUTREACH_LEAD_PRESETS } from "@/lib/presets";

function pickFirst(value: string | string[] | undefined): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value[0] ?? "";
  return "";
}

async function HomeLoader({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const presetParam = pickFirst(params.preset).trim();
  const matched =
    OUTREACH_LEAD_PRESETS.find((p) => p.id === presetParam) ?? OUTREACH_LEAD_PRESETS[0];

  const brand = pickFirst(params.brand).trim().slice(0, 80) || matched.businessName;
  const owner = pickFirst(params.owner).trim().slice(0, 60) || matched.ownerName;
  const area = pickFirst(params.area).trim().slice(0, 80) || matched.area;

  return (
    <HomeOfferDemo
      initialPresetId={matched.id}
      initialBrand={brand}
      initialOwner={owner}
      initialArea={area}
    />
  );
}

export default function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#faf8f4] flex items-center justify-center p-6 text-sm font-medium text-[#1b4332]">
          Loading 45-second mobile grooming demo...
        </div>
      }
    >
      <HomeLoader searchParams={searchParams} />
    </Suspense>
  );
}

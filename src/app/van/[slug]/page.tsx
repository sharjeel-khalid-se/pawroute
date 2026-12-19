import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { Lock } from "lucide-react";
import { VanDashboardClient } from "@/components/VanDashboardClient";
import { loadVanDashboardData } from "@/lib/van-data";

function pickFirst(value: string | string[] | undefined): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value[0] ?? "";
  return "";
}

async function VanPageLoader({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const { slug } = await params;
  const query = await searchParams;
  const key = pickFirst(query.key);

  const result = await loadVanDashboardData(slug, key);

  if (!result.ok) {
    return (
      <main className="min-h-screen bg-[#faf8f4] flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-3xl border border-[#e6e0d5] bg-white p-8 text-center shadow-xs space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#fdf2eb] text-[#c86d3b]">
            <Lock className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="font-[family-name:var(--font-fraunces)] text-2xl font-semibold text-[#1b4332]">
            Private Van Companion
          </h1>
          <p className="text-sm text-[#5a655f]">
            {result.status === 404
              ? "This grooming van profile was not found."
              : "A valid secret access key (?key=...) is required to open this van schedule."}
          </p>
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#1b4332] px-5 text-sm font-semibold text-white hover:bg-[#143326]"
          >
            Return Home
          </Link>
        </div>
      </main>
    );
  }

  return <VanDashboardClient initialData={result.data} vanKey={key} />;
}

function VanFallback() {
  return (
    <div className="min-h-screen bg-[#faf8f4] flex items-center justify-center p-6">
      <div className="rounded-2xl border border-[#e6e0d5] bg-white px-6 py-4 text-sm font-medium text-[#1b4332] shadow-xs">
        Loading van companion...
      </div>
    </div>
  );
}

export default function VanPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<VanFallback />}>
      <VanPageLoader params={params} searchParams={searchParams} />
    </Suspense>
  );
}

import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { Lock } from "lucide-react";
import { NoShowActionClient } from "@/components/NoShowActionClient";
import { verifySignedNoShowToken } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function pickFirst(value: string | string[] | undefined): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value[0] ?? "";
  return "";
}

async function NoShowActionLoader({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const { id } = await params;
  const query = await searchParams;
  const exp = pickFirst(query.exp);
  const sig = pickFirst(query.sig);

  if (!UUID_RE.test(id) || !verifySignedNoShowToken(id, exp, sig)) {
    return (
      <div className="w-full max-w-md rounded-3xl border border-[#e6e0d5] bg-white p-8 text-center shadow-xs space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#fdf2eb] text-[#c86d3b]">
          <Lock className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="font-[family-name:var(--font-fraunces)] text-2xl font-semibold text-[#1b4332]">
          Action Link Expired or Invalid
        </h1>
        <p className="text-sm text-[#5a655f]">
          Open your private Van Companion schedule to process a no-show policy fee.
        </p>
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#1b4332] px-5 text-sm font-semibold text-white"
        >
          Return Home
        </Link>
      </div>
    );
  }

  const sb = getSupabaseAdmin();
  const { data: booking } = await sb
    .from("bookings")
    .select(
      "id, tenant_id, owner_name, pet_name, scheduled_date, policy_ref, policy_fee_amount, card_last4, stripe_payment_method_id, status, no_show_payment_intent_id"
    )
    .eq("id", id)
    .maybeSingle();

  if (!booking) {
    return (
      <div className="w-full max-w-md rounded-3xl border border-[#e6e0d5] bg-white p-8 text-center shadow-xs">
        <h1 className="font-[family-name:var(--font-fraunces)] text-xl font-semibold text-[#1b4332]">
          Booking Not Found
        </h1>
      </div>
    );
  }

  const { data: tenant } = await sb
    .from("tenants")
    .select("business_name, no_show_fee")
    .eq("id", booking.tenant_id)
    .single();

  return (
    <NoShowActionClient
      bookingId={booking.id}
      exp={exp}
      sig={sig}
      businessName={tenant?.business_name ?? "PawRoute"}
      ownerName={booking.owner_name}
      petName={booking.pet_name}
      scheduledDate={booking.scheduled_date}
      policyRef={booking.policy_ref}
      feeAmount={booking.policy_fee_amount || tenant?.no_show_fee || 50}
      cardLast4={booking.card_last4}
      hasCardOnFile={Boolean(booking.stripe_payment_method_id)}
      alreadyCharged={
        Boolean(booking.no_show_payment_intent_id) || booking.status === "no_show_charged"
      }
    />
  );
}

export default function NoShowActionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <main className="min-h-screen bg-[#faf8f4] flex items-center justify-center px-4 py-12">
      <Suspense
        fallback={
          <div className="rounded-2xl border border-[#e6e0d5] bg-white px-6 py-4 text-sm font-medium text-[#1b4332]">
            Verifying policy link...
          </div>
        }
      >
        <NoShowActionLoader params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

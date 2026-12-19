import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy | PawRoute",
  description: "How booking details, coat photos, and SMS consent data are handled.",
};

export default function PrivacyPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
      <div className="rounded-3xl border border-[#e6e0d5] bg-white p-6 sm:p-10 shadow-xs space-y-6">
        <header className="space-y-2 border-b border-[#efe9df] pb-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#c86d3b]">
            Legal &amp; SMS Compliance
          </p>
          <h1 className="font-[family-name:var(--font-fraunces)] text-3xl font-semibold text-[#1b4332]">
            Privacy Policy
          </h1>
          <p className="text-sm text-[#5a655f]">Last updated: December 19, 2026</p>
        </header>

        <section className="space-y-2 text-sm leading-relaxed text-[#1c2420]">
          <h2 className="text-base font-semibold text-[#1b4332]">1. Information We Collect</h2>
          <p className="text-[#4a544e]">
            When you submit a mobile grooming booking or waitlist request, we collect your name,
            phone number, optional email address, service street address, zip code, pet details
            (name, breed, size, coat condition), and any coat photo you choose to upload. If card
            verification is enabled, payment details are tokenized directly by Stripe and are never
            stored on our servers.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-[#1c2420]">
          <h2 className="text-base font-semibold text-[#1b4332]">2. How We Use Your Information</h2>
          <p className="text-[#4a544e]">
            We use this information solely to confirm your neighborhood route day, estimate groom
            duration and pricing, send appointment updates, manage waitlist availability, and
            enforce the agreed 24-hour cancellation and driveway no-show policy.
          </p>
        </section>

        <section className="rounded-2xl border border-[#cfe1d6] bg-[#e8f2ec] p-4 space-y-2 text-sm">
          <h2 className="text-base font-semibold text-[#1b4332]">
            3. SMS / Text Messaging Data Sharing
          </h2>
          <p className="text-[#1c2420]">
            No mobile information will be shared with third parties or affiliates for marketing or
            promotional purposes. Text messaging originator opt-in data and consent will not be
            shared with any third parties, excluding aggregators and providers strictly necessary
            to deliver transactional appointment messages you requested.
          </p>
          <p className="text-[#1c2420]">
            You may opt out of SMS messages at any time by replying <strong>STOP</strong>, or get
            assistance by replying <strong>HELP</strong>.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-[#1c2420]">
          <h2 className="text-base font-semibold text-[#1b4332]">4. Data Retention &amp; Deletion</h2>
          <p className="text-[#4a544e]">
            Appointment and policy consent records are retained only as needed to provide grooming
            services and resolve payment disputes. To request correction or deletion of your
            information, contact your mobile groomer directly using the number on your booking
            confirmation.
          </p>
        </section>

        <div className="pt-2 flex flex-wrap gap-4 text-sm font-semibold text-[#1b4332]">
          <Link href="/terms" className="underline hover:text-[#143326]">
            Terms &amp; Cancellation Policy
          </Link>
          <Link href="/" className="underline hover:text-[#143326]">
            Home
          </Link>
        </div>
      </div>
    </main>
  );
}

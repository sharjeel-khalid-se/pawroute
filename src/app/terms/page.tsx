import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Terms & Cancellation Policy | PawRoute",
  description: "Appointment booking terms, 24-hour cancellation policy, and SMS program terms.",
};

export default function TermsPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
      <div className="rounded-3xl border border-[#e6e0d5] bg-white p-6 sm:p-10 shadow-xs space-y-6">
        <header className="space-y-2 border-b border-[#efe9df] pb-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#c86d3b]">
            Legal &amp; Booking Terms
          </p>
          <h1 className="font-[family-name:var(--font-fraunces)] text-3xl font-semibold text-[#1b4332]">
            Terms of Service &amp; Cancellation Policy
          </h1>
          <p className="text-sm text-[#5a655f]">Last updated: December 19, 2026</p>
        </header>

        <section className="space-y-2 text-sm leading-relaxed text-[#1c2420]">
          <h2 className="text-base font-semibold text-[#1b4332]">1. Estimates &amp; Coat Condition</h2>
          <p className="text-[#4a544e]">
            Online quotes are estimates based on the dog size, breed, and coat condition reported at
            booking. Heavily tangled or matted coats require extra time and specialized care and may
            include the disclosed matting buffer surcharge shown before you confirm your slot.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-[#1c2420]">
          <h2 className="text-base font-semibold text-[#1b4332]">
            2. 24-Hour Cancellation &amp; Driveway No-Show Policy
          </h2>
          <p className="text-[#4a544e]">
            Because mobile grooming reserves a dedicated van time block and neighborhood route,
            please cancel or reschedule at least <strong>24 hours before</strong> your appointment.
            Late cancellations or driveway no-shows may be charged the fee disclosed at checkout
            (typically $50) to the card saved on file.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-[#1c2420]">
          <h2 className="text-base font-semibold text-[#1b4332]">3. SMS Messaging Program Terms</h2>
          <ul className="list-disc pl-5 space-y-1 text-[#4a544e]">
            <li>
              <strong>Program:</strong> Transactional appointment confirmations, missed-call quote
              links, arrival reminders, and policy receipts.
            </li>
            <li>
              <strong>Frequency:</strong> Message frequency varies based on your appointment
              activity.
            </li>
            <li>
              <strong>Rates:</strong> Message and data rates may apply from your mobile carrier.
            </li>
            <li>
              <strong>Opt-Out:</strong> Reply <strong>STOP</strong> to any message to unsubscribe at
              any time. Reply <strong>HELP</strong> for assistance.
            </li>
            <li>
              <strong>Consent:</strong> Consent to receive automated texts is not required as a
              condition of booking.
            </li>
          </ul>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-[#1c2420]">
          <h2 className="text-base font-semibold text-[#1b4332]">4. Service Area &amp; Waitlist</h2>
          <p className="text-[#4a544e]">
            Appointments are grouped by neighborhood route day to minimize travel time and keep
            arrivals reliable. Requests outside active service zips are placed on a waitlist with no
            card hold or obligation.
          </p>
        </section>

        <div className="pt-2 flex flex-wrap gap-4 text-sm font-semibold text-[#1b4332]">
          <Link href="/privacy" className="underline hover:text-[#143326]">
            Privacy Policy
          </Link>
          <Link href="/" className="underline hover:text-[#143326]">
            Home
          </Link>
        </div>
      </div>
    </main>
  );
}

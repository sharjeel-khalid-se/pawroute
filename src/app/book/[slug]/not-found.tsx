import Link from "next/link";
import { MapPin } from "lucide-react";

export default function BookingNotFound() {
  return (
    <main className="min-h-screen bg-[#faf8f4] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-3xl border border-[#e6e0d5] bg-white p-8 text-center shadow-xs space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#fdf2eb] text-[#c86d3b]">
          <MapPin className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="font-[family-name:var(--font-fraunces)] text-2xl font-semibold text-[#1b4332]">
          Booking Link Not Found
        </h1>
        <p className="text-sm text-[#5a655f]">
          This mobile groomer link may have moved or is not active yet. Check the URL from your text
          message and try again.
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

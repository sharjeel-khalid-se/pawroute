"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  CalendarCheck,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  MapPin,
  MessageSquare,
  PhoneCall,
  PhoneOff,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { OUTREACH_LEAD_PRESETS } from "@/lib/presets";

interface HomeOfferDemoProps {
  initialPresetId: string;
  initialBrand: string;
  initialOwner: string;
  initialArea: string;
}

export function HomeOfferDemo({
  initialPresetId,
  initialBrand,
  initialOwner,
  initialArea,
}: HomeOfferDemoProps) {
  const [presetId, setPresetId] = useState(initialPresetId);
  const activePreset = useMemo(
    () => OUTREACH_LEAD_PRESETS.find((p) => p.id === presetId) ?? OUTREACH_LEAD_PRESETS[0],
    [presetId]
  );

  const [brand, setBrand] = useState(initialBrand);
  const [owner, setOwner] = useState(initialOwner);
  const [area, setArea] = useState(initialArea);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [missedTriggered, setMissedTriggered] = useState(false);
  const [zipMode, setZipMode] = useState<"in" | "out">("in");
  const [dogSize, setDogSize] = useState<"small" | "medium" | "large">("large");
  const [coat, setCoat] = useState<"maintained" | "tangled" | "matted">("matted");
  const [noShowSent, setNoShowSent] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const pricing = useMemo(() => {
    const base =
      dogSize === "small"
        ? { low: 85, high: 105, mins: 75 }
        : dogSize === "medium"
          ? { low: 110, high: 135, mins: 90 }
          : { low: 155, high: 205, mins: 120 };
    const add =
      coat === "matted"
        ? { fee: 35, mins: 45, label: "+$35 / +45 min matting buffer" }
        : coat === "tangled"
          ? { fee: 15, mins: 15, label: "+$15 / +15 min tangles buffer" }
          : { fee: 0, mins: 0, label: "Maintained coat (no surcharge)" };
    return {
      low: base.low + add.fee,
      high: base.high + add.fee,
      mins: base.mins + add.mins,
      bufferLabel: add.label,
    };
  }, [dogSize, coat]);

  const smsPreview = useMemo(() => {
    return `Hey! This is ${brand}. I'm hands-on grooming a pup right now and can't grab the phone. Check our day in your neighborhood, get an instant quote & lock a spot in 30 sec: /book/${activePreset.id} (Reply STOP to opt out)`;
  }, [brand, activePreset.id]);

  const shareUrl = useMemo(() => {
    if (typeof window === "undefined") {
      return `/?preset=${encodeURIComponent(presetId)}`;
    }
    const url = new URL(window.location.origin);
    url.searchParams.set("preset", presetId);
    return url.toString();
  }, [presetId]);

  function handleSelectPreset(nextId: string) {
    const found = OUTREACH_LEAD_PRESETS.find((p) => p.id === nextId);
    if (!found) return;
    setPresetId(found.id);
    setBrand(found.businessName);
    setOwner(found.ownerName);
    setArea(found.area);
    setMissedTriggered(false);
    setNoShowSent(false);
    setZipMode("in");
    setStep(1);
    if (typeof window !== "undefined") {
      const next = new URL(window.location.href);
      next.searchParams.set("preset", found.id);
      next.searchParams.delete("brand");
      next.searchParams.delete("owner");
      next.searchParams.delete("area");
      window.history.replaceState({}, "", next.toString());
    }
  }

  async function handleCopyUrl() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Clipboard blocked
    }
  }

  return (
    <div className="min-h-screen bg-[#faf8f4] text-[#1c2420]">
      {/* Slim Header */}
      <header className="sticky top-0 z-20 border-b border-[#e6e0d5] bg-[#faf8f4]/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1b4332] text-white">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate font-[family-name:var(--font-fraunces)] text-base sm:text-lg font-semibold text-[#1b4332]">
                  {brand}
                </span>
                <span className="hidden rounded-full bg-[#e8f2ec] px-2 py-0.5 text-[11px] font-semibold text-[#1b4332] sm:inline-block">
                  45-Sec Mockup
                </span>
              </div>
              <p className="truncate text-xs text-[#5a655f]">
                Prepared for {owner} · {area}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="demo-preset-select" className="sr-only">
              Preview prospect preset
            </label>
            <select
              id="demo-preset-select"
              value={presetId}
              onChange={(e) => handleSelectPreset(e.target.value)}
              className="max-w-[180px] sm:max-w-[230px] rounded-xl border border-[#d7d0c3] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1c2420]"
            >
              {OUTREACH_LEAD_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.businessName}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => void handleCopyUrl()}
              className="inline-flex items-center gap-1 rounded-xl border border-[#d7d0c3] bg-white px-3 py-1.5 text-xs font-semibold text-[#1c2420] hover:bg-[#f3efe7]"
            >
              {copiedLink ? (
                <Check className="h-3.5 w-3.5 text-[#1b4332]" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedLink ? "Copied" : "Copy Link"}
            </button>

            <Link
              href="/book/am-grooms"
              className="inline-flex items-center gap-1 rounded-xl bg-[#1b4332] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#143326]"
            >
              Live Client Portal
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-12">
        {/* Hero Split: Phone Demo + Outcome Copy */}
        <section className="grid items-start gap-8 lg:grid-cols-12">
          {/* Left: 45-Sec Interactive Phone */}
          <div className="lg:col-span-5 flex flex-col items-center">
            <div className="w-full max-w-[380px] rounded-[38px] border-[8px] border-[#1c2420] bg-[#1c2420] p-1.5 shadow-[0_24px_60px_-20px_rgba(27,67,50,0.3)]">
              <div className="overflow-hidden rounded-[30px] bg-[#faf8f4]">
                <div className="flex items-center justify-between bg-white px-5 pt-3 pb-2 border-b border-[#efe9df] text-[11px] font-semibold">
                  <span>2:14 PM</span>
                  <div className="h-4 w-20 rounded-full bg-[#1c2420]" aria-hidden="true" />
                  <span className="text-[#1b4332]">5G</span>
                </div>

                <div className="p-4 space-y-3.5 min-h-[470px]">
                  <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#e6e0d5] bg-white p-1">
                    {[
                      { id: 1 as const, label: "1. Missed Call" },
                      { id: 2 as const, label: "2. Zip & Coat" },
                      { id: 3 as const, label: "3. Policy Lock" },
                    ].map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setStep(s.id)}
                        className={`rounded-lg py-1.5 text-[11px] font-semibold transition ${
                          step === s.id
                            ? "bg-[#1b4332] text-white"
                            : "text-[#5a655f] hover:bg-[#f3efe7]"
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>

                  {step === 1 && (
                    <div className="animate-slide-up space-y-3">
                      <div className="rounded-2xl border border-[#f2c6ac] bg-[#fdf2eb] p-3 text-xs text-[#6f3518]">
                        <p className="font-semibold text-[#9a4419]">
                          Inside van · Dryer running
                        </p>
                        <p className="mt-0.5">
                          80–85% of callers hang up without leaving a voicemail ($90–$220+ lost per
                          call).
                        </p>
                      </div>

                      <div className="rounded-2xl border border-[#e6e0d5] bg-white p-4 text-center space-y-2.5">
                        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#e8f2ec] text-[#1b4332]">
                          {missedTriggered ? (
                            <PhoneOff className="h-5 w-5 text-[#c86d3b]" />
                          ) : (
                            <PhoneCall className="h-5 w-5" />
                          )}
                        </div>
                        <p className="font-[family-name:var(--font-fraunces)] text-lg font-semibold">
                          Incoming Lead Call
                        </p>
                        <p className="text-xs text-[#5a655f]">
                          Potential $155+ XL Doodle groom in {area}
                        </p>

                        {!missedTriggered ? (
                          <button
                            type="button"
                            onClick={() => setMissedTriggered(true)}
                            className="min-h-[44px] w-full rounded-xl bg-[#c86d3b] px-4 text-xs font-semibold text-white hover:bg-[#b25c2e]"
                          >
                            Tap: Simulate Missed Call
                          </button>
                        ) : (
                          <div className="space-y-2.5 text-left">
                            <div className="rounded-xl border border-[#cfe1d6] bg-[#e8f2ec] p-3 text-[11px] leading-relaxed text-[#1c2420]">
                              <p className="font-semibold text-[#1b4332] mb-1 flex items-center gap-1">
                                <MessageSquare className="h-3 w-3" />
                                Auto text-back sent in &lt;2 sec:
                              </p>
                              {smsPreview}
                            </div>
                            <button
                              type="button"
                              onClick={() => setStep(2)}
                              className="min-h-[44px] w-full rounded-xl bg-[#1b4332] px-4 text-xs font-semibold text-white hover:bg-[#143326]"
                            >
                              Open 30-Sec Screening Link →
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {step === 2 && (
                    <div className="animate-slide-up space-y-3">
                      <div className="rounded-2xl border border-[#e6e0d5] bg-white p-3.5 space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold">Zip Route Gatekeeper</span>
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => setZipMode("in")}
                              className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                                zipMode === "in"
                                  ? "bg-[#1b4332] text-white"
                                  : "bg-[#e8f2ec] text-[#1b4332]"
                              }`}
                            >
                              In-Zone ({activePreset.inZoneZip})
                            </button>
                            <button
                              type="button"
                              onClick={() => setZipMode("out")}
                              className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                                zipMode === "out"
                                  ? "bg-[#b45309] text-white"
                                  : "bg-[#fef6e7] text-[#92400e]"
                              }`}
                            >
                              Out ({activePreset.outOfZoneZip})
                            </button>
                          </div>
                        </div>

                        <div
                          className={`rounded-xl p-2.5 text-[11px] flex items-start gap-2 ${
                            zipMode === "in"
                              ? "bg-[#e8f2ec] text-[#1b4332]"
                              : "bg-[#fef6e7] text-[#92400e]"
                          }`}
                        >
                          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          {zipMode === "in" ? (
                            <span>
                              <strong>{activePreset.routeDay} Route</strong> ·{" "}
                              {activePreset.routeCity} ({activePreset.routeWindow})
                            </span>
                          ) : (
                            <span>
                              Outside active loop — routed to <strong>Waitlist</strong> so you skip
                              a 45-min drive.
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="rounded-2xl border border-[#e6e0d5] bg-white p-3.5 space-y-2.5">
                        <div className="grid grid-cols-3 gap-1">
                          {(["small", "medium", "large"] as const).map((sz) => (
                            <button
                              key={sz}
                              type="button"
                              onClick={() => setDogSize(sz)}
                              className={`rounded-lg border py-1.5 text-[11px] font-semibold capitalize ${
                                dogSize === sz
                                  ? "border-[#1b4332] bg-[#1b4332] text-white"
                                  : "border-[#d7d0c3] text-[#5a655f]"
                              }`}
                            >
                              {sz === "large" ? "XL/Doodle" : sz}
                            </button>
                          ))}
                        </div>

                        <div className="grid grid-cols-3 gap-1">
                          {(["maintained", "tangled", "matted"] as const).map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setCoat(c)}
                              className={`rounded-lg border py-1.5 text-[11px] font-semibold capitalize ${
                                coat === c
                                  ? c === "matted"
                                    ? "border-[#c86d3b] bg-[#c86d3b] text-white"
                                    : "border-[#1b4332] bg-[#1b4332] text-white"
                                  : "border-[#d7d0c3] text-[#5a655f]"
                              }`}
                            >
                              {c}
                            </button>
                          ))}
                        </div>

                        <div className="rounded-xl bg-[#f4f9f6] border border-[#dce8e0] p-2.5 flex items-center justify-between text-xs">
                          <div>
                            <p className="text-[10px] font-semibold uppercase text-[#5a655f]">
                              Quote + Coat Buffer
                            </p>
                            <p className="text-base font-bold text-[#1b4332]">
                              ${pricing.low}–${pricing.high}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="font-semibold">{pricing.mins} min slot</p>
                            <p className="text-[10px] text-[#9a4419]">{pricing.bufferLabel}</p>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setStep(3)}
                        className="min-h-[44px] w-full rounded-xl bg-[#1b4332] px-4 text-xs font-semibold text-white hover:bg-[#143326]"
                      >
                        Lock Card &amp; 24h Policy →
                      </button>
                    </div>
                  )}

                  {step === 3 && (
                    <div className="animate-slide-up space-y-3">
                      <div className="rounded-2xl border border-[#c7dfd0] bg-[#e8f2ec] p-4 text-center space-y-1">
                        <CheckCircle2 className="mx-auto h-8 w-8 text-[#1b4332]" />
                        <p className="font-[family-name:var(--font-fraunces)] text-base font-semibold text-[#1b4332]">
                          {zipMode === "in"
                            ? `Spot Confirmed · ${activePreset.routeDay}`
                            : "Added to Route Waitlist"}
                        </p>
                        <p className="text-xs text-[#2d5a45]">
                          ${pricing.low}–${pricing.high} ({pricing.mins}m) · Card •••• 4242 saved
                        </p>
                      </div>

                      <div className="rounded-2xl border border-[#f2c6ac] bg-[#fdf2eb] p-3.5 space-y-2.5">
                        <p className="flex items-center gap-1.5 text-xs font-semibold text-[#9a4419]">
                          <ShieldCheck className="h-4 w-4" />
                          1-Click &ldquo;Bad Guy&rdquo; Policy Enforcer
                        </p>
                        <p className="text-[11px] text-[#6f3518]">
                          Client not home when your van parks? One tap charges the $50 fee and sends
                          a neutral receipt — zero awkward texting.
                        </p>
                        {!noShowSent ? (
                          <button
                            type="button"
                            onClick={() => setNoShowSent(true)}
                            className="min-h-[40px] w-full rounded-xl border border-[#c86d3b] bg-white text-xs font-semibold text-[#a4491d] hover:bg-[#c86d3b] hover:text-white"
                          >
                            Simulate Driveway No-Show ($50)
                          </button>
                        ) : (
                          <p className="rounded-xl bg-white border border-[#e6c2ad] p-2.5 text-[11px] leading-relaxed">
                            Automated Policy Notice from {brand}: Per the 24-hour cancellation
                            policy on file (Ref: POL-{activePreset.inZoneZip}-4821), card •••• 4242
                            was charged $50.00. Reply anytime to rebook.
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setMissedTriggered(false);
                          setNoShowSent(false);
                          setStep(1);
                        }}
                        className="min-h-[40px] w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#d7d0c3] bg-white text-xs font-semibold text-[#1c2420]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Replay 45-Sec Demo
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Right: Grand Slam Offer & Value Stack */}
          <div className="lg:col-span-7 space-y-6">
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#c86d3b]">
                For 1-Van Independent US Mobile Groomers · Zero CRM Migration
              </p>
              <h1 className="font-[family-name:var(--font-fraunces)] text-3xl sm:text-4xl font-semibold tracking-tight text-[#1b4332]">
                The &ldquo;Full-Van, Zero Phone-Tag&rdquo; Booking System
              </h1>
              <p className="text-sm sm:text-base leading-relaxed text-[#5a655f]">
                Keep your own phone number, Google Calendar, and Stripe account. Plug in an
                invisible automation layer that catches missed calls while your hands are on a dog,
                blocks 45-minute drives, screens matted coats upfront, and enforces 24h cancellation
                protection — <strong>live in 5 days</strong>.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {[
                {
                  title: "1. Missed-Call Text-Back (<2 sec)",
                  desc: "Auto-texts missed callers a 30-second mobile link before they dial the next van (with Day-1 email alerts while A2P 10DLC approves).",
                },
                {
                  title: "2. Zip-Code Route Gatekeeper",
                  desc: "Matches every inquiry to your scheduled neighborhood day; out-of-radius zips go straight to a polite waitlist.",
                },
                {
                  title: "3. Coat-Photo & Matting Buffer",
                  desc: "Collects breed, size, and coat photo upfront — automatically adding +$35 and +45 min for matted coats.",
                },
                {
                  title: "4. 1-Click 'Bad Guy' No-Show Enforcer",
                  desc: "Saves a card on file via Stripe SetupIntent + timestamped policy proof; 1 tap sends a neutral $50 receipt.",
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className="rounded-2xl border border-[#e6e0d5] bg-white p-4 shadow-xs space-y-1"
                >
                  <p className="text-sm font-semibold text-[#1b4332]">{item.title}</p>
                  <p className="text-xs leading-relaxed text-[#5a655f]">{item.desc}</p>
                </div>
              ))}
            </div>

            {/* Pricing & 30-Day Guarantee */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-3xl border-2 border-[#1b4332] bg-white p-5 space-y-3 shadow-xs">
                <span className="inline-block rounded-full bg-[#e8f2ec] px-2.5 py-0.5 text-[11px] font-semibold text-[#1b4332]">
                  Founding Case-Study Pilot (First 3 Vans)
                </span>
                <p className="font-[family-name:var(--font-fraunces)] text-2xl font-semibold text-[#1b4332]">
                  $297 setup <span className="text-sm font-normal text-[#5a655f]">+ $97/mo</span>
                </p>
                <p className="text-xs text-[#5a655f]">
                  Done-for-you in 5 days for a short video testimonial after your first recovered
                  bookings.
                </p>
              </div>

              <div className="rounded-3xl border border-[#e6e0d5] bg-white p-5 space-y-3 shadow-xs">
                <span className="inline-block rounded-full bg-[#f3efe7] px-2.5 py-0.5 text-[11px] font-semibold text-[#5a655f]">
                  Standard Offer (After First 3 Wins)
                </span>
                <p className="font-[family-name:var(--font-fraunces)] text-2xl font-semibold text-[#1c2420]">
                  $597–$997 <span className="text-sm font-normal text-[#5a655f]">+ $149/mo</span>
                </p>
                <p className="text-xs text-[#5a655f]">
                  30-day guarantee: recover 3 bookings or save 5+ hrs/wk, or your month is free.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              <Link
                href="/book/am-grooms"
                className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#1b4332] px-5 text-sm font-semibold text-white hover:bg-[#143326]"
              >
                <CalendarCheck className="h-4 w-4" />
                Try Real Client Booking Portal
              </Link>
              <Link
                href="/onboarding"
                className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border border-[#1b4332] bg-white px-5 text-sm font-semibold text-[#1b4332] hover:bg-[#e8f2ec]"
              >
                <CreditCard className="h-4 w-4" />
                10-Minute Van Setup Sheet
              </Link>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

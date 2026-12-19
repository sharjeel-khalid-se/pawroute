"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { loadStripe, type Stripe, type StripeCardElement, type StripeElements } from "@stripe/stripe-js";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  Clock,
  CreditCard,
  ImagePlus,
  Loader2,
  MapPin,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";

type DogSize = "small" | "medium" | "large";
type CoatCondition = "maintained" | "tangled" | "matted";

interface PricingTier {
  low: number;
  high: number;
  mins: number;
}

export interface PublicRouteZone {
  zip: string;
  city: string;
  serviceDay: string;
  windowLabel: string;
}

export interface PublicTenantProfile {
  slug: string;
  businessName: string;
  area: string;
  timezone: string;
  pricing: Record<DogSize, PricingTier>;
  rules: {
    tangledFee: number;
    tangledMins: number;
    mattedFee: number;
    mattedMins: number;
    noShowFee: number;
    maxDogsPerDay: number;
  };
  zones: PublicRouteZone[];
}

interface AvailableSlot {
  date: string;
  dateLabel: string;
  dayName: string;
  startTime: string;
  endTime: string;
  label: string;
  endLabel: string;
  durationMinutes: number;
  spotsLeft: number;
}

interface AvailabilityResponse {
  ok: boolean;
  inZone: boolean;
  waitlistAvailable: boolean;
  zip: string;
  zone?: PublicRouteZone;
  slots: AvailableSlot[];
  dates?: Array<{ date: string; dateLabel: string; dayName: string }>;
  error?: string;
}

interface ConfirmedBooking {
  booking_ref: string;
  policy_ref: string;
  status: string;
  pet_name: string;
  breed: string;
  coat_condition: CoatCondition;
  scheduled_date: string;
  start_time: string;
  duration_minutes: number;
  estimate_low: number;
  estimate_high: number;
  matting_surcharge: number;
  card_last4: string | null;
}

interface BookingClientProps {
  tenant: PublicTenantProfile;
  initialPhone: string;
  initialZip: string;
  stripePublishableKey: string;
}

function sanitizeZip(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, 5);
}

function computeLocalEstimate(
  pricing: Record<DogSize, PricingTier>,
  rules: PublicTenantProfile["rules"],
  size: DogSize,
  coat: CoatCondition
) {
  const base = pricing[size] ?? pricing.medium;
  const add =
    coat === "matted"
      ? {
          fee: rules.mattedFee,
          mins: rules.mattedMins,
          label: `Matted buffer (+$${rules.mattedFee} / +${rules.mattedMins}m)`,
        }
      : coat === "tangled"
        ? {
            fee: rules.tangledFee,
            mins: rules.tangledMins,
            label: `Tangled buffer (+$${rules.tangledFee} / +${rules.tangledMins}m)`,
          }
        : {
            fee: 0,
            mins: 0,
            label: "Maintained coat (no surcharge)",
          };
  return {
    low: base.low + add.fee,
    high: base.high + add.fee,
    durationMinutes: base.mins + add.mins,
    surcharge: add.fee,
    bufferLabel: add.label,
  };
}

export function BookingClient({
  tenant,
  initialPhone,
  initialZip,
  stripePublishableKey,
}: BookingClientProps) {
  const stripeEnabled = Boolean(stripePublishableKey);
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Step 1: Zip & route state
  const [zip, setZip] = useState(sanitizeZip(initialZip));
  const [checkingZip, setCheckingZip] = useState(false);
  const [availability, setAvailability] = useState<AvailabilityResponse | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [selectedStartTime, setSelectedStartTime] = useState<string>("");
  const selectedDateRef = useRef<string>("");
  const selectedStartTimeRef = useRef<string>("");

  useEffect(() => {
    selectedDateRef.current = selectedDate;
    selectedStartTimeRef.current = selectedStartTime;
  }, [selectedDate, selectedStartTime]);

  // Step 2: Owner, pet & coat photo state
  const [ownerName, setOwnerName] = useState("");
  const [ownerPhone, setOwnerPhone] = useState(initialPhone);
  const [ownerEmail, setOwnerEmail] = useState("");
  const [streetAddress, setStreetAddress] = useState("");
  const [petName, setPetName] = useState("");
  const [breed, setBreed] = useState("");
  const [dogSize, setDogSize] = useState<DogSize>("medium");
  const [coatCondition, setCoatCondition] = useState<CoatCondition>("maintained");
  const [coatPhotoUrl, setCoatPhotoUrl] = useState<string | null>(null);
  const [coatPhotoName, setCoatPhotoName] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Step 3: Policy, A2P consent & Stripe CardElement
  const [policyAccepted, setPolicyAccepted] = useState(false);
  const [smsConsent, setSmsConsent] = useState(false); // MUST stay unchecked by default for A2P 10DLC
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [slotNotice, setSlotNotice] = useState<string | null>(null);

  // Completion state
  const [confirmed, setConfirmed] = useState<{
    booking: ConfirmedBooking;
    zone?: PublicRouteZone;
    slotLabel: string;
  } | null>(null);
  const [waitlisted, setWaitlisted] = useState<{
    waitlistId: string;
    zip: string;
    message: string;
  } | null>(null);

  // Stripe imperative refs
  const cardMountRef = useRef<HTMLDivElement | null>(null);
  const stripeRef = useRef<Stripe | null>(null);
  const elementsRef = useRef<StripeElements | null>(null);
  const cardElementRef = useRef<StripeCardElement | null>(null);
  const [stripeReady, setStripeReady] = useState(false);
  const [cardError, setCardError] = useState<string | null>(null);

  const estimate = useMemo(
    () => computeLocalEstimate(tenant.pricing, tenant.rules, dogSize, coatCondition),
    [tenant.pricing, tenant.rules, dogSize, coatCondition]
  );

  const policyText = useMemo(
    () =>
      `I agree to ${tenant.businessName}'s 24-hour cancellation and driveway no-show policy ($${tenant.rules.noShowFee} fee for late cancellations within 24 hours or missed driveway appointments).`,
    [tenant.businessName, tenant.rules.noShowFee]
  );

  const fetchAvailability = useCallback(
    async (targetZip: string, durationMins: number) => {
      if (targetZip.length !== 5) {
        setAvailability(null);
        return;
      }
      setCheckingZip(true);
      setErrorMsg(null);
      setSlotNotice(null);
      try {
        const res = await fetch(
          `/api/tenants/${encodeURIComponent(tenant.slug)}/availability?zip=${encodeURIComponent(
            targetZip
          )}&duration=${encodeURIComponent(String(durationMins))}`,
          { cache: "no-store" }
        );
        const data = (await res.json()) as AvailabilityResponse;
        if (!res.ok || !data.ok) {
          throw new Error(data.error || "Could not check availability right now.");
        }
        setAvailability(data);
        if (data.inZone && data.slots.length > 0) {
          const prevDate = selectedDateRef.current;
          const prevTime = selectedStartTimeRef.current;
          const nextDate = data.slots.some((s) => s.date === prevDate)
            ? prevDate
            : data.slots[0].date;
          const exactMatch =
            prevDate &&
            prevTime &&
            data.slots.some((s) => s.date === nextDate && s.startTime === prevTime);

          setSelectedDate(nextDate);
          if (exactMatch) {
            setSelectedStartTime(prevTime);
          } else {
            const firstForDate =
              data.slots.find((s) => s.date === nextDate) ?? data.slots[0];
            if (prevTime && prevDate === nextDate) {
              setSlotNotice(
                "Your previously selected time no longer fits this groom length — updated to the next open slot."
              );
            }
            setSelectedStartTime(firstForDate.startTime);
          }
        } else {
          setSelectedDate("");
          setSelectedStartTime("");
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Could not check your zip code.");
      } finally {
        setCheckingZip(false);
      }
    },
    [tenant.slug]
  );

  // Auto-check availability when 5-digit zip or required duration changes
  useEffect(() => {
    if (zip.length !== 5) return;
    const timer = setTimeout(() => {
      void fetchAvailability(zip, estimate.durationMinutes);
    }, 180);
    return () => clearTimeout(timer);
  }, [zip, estimate.durationMinutes, fetchAvailability]);

  // Mount Stripe CardElement lazily when entering Step 3
  useEffect(() => {
    if (step !== 3 || !stripeEnabled || !availability?.inZone) return;
    let active = true;
    let mountedCard: StripeCardElement | null = null;

    async function mountStripeCard() {
      const stripe = await loadStripe(stripePublishableKey);
      if (!active || !stripe || !cardMountRef.current) return;
      stripeRef.current = stripe;
      const elements = stripe.elements();
      elementsRef.current = elements;
      mountedCard = elements.create("card", {
        style: {
          base: {
            fontSize: "16px",
            color: "#1c2420",
            fontFamily: "system-ui, -apple-system, sans-serif",
            "::placeholder": { color: "#8a948e" },
          },
          invalid: { color: "#b23b1e" },
        },
      });
      mountedCard.on("change", (ev) => {
        setCardError(ev.error ? ev.error.message : null);
      });
      mountedCard.mount(cardMountRef.current);
      cardElementRef.current = mountedCard;
      setStripeReady(true);
    }

    void mountStripeCard();

    return () => {
      active = false;
      setStripeReady(false);
      if (mountedCard) {
        mountedCard.destroy();
      }
      cardElementRef.current = null;
    };
  }, [step, stripeEnabled, availability?.inZone, stripePublishableKey]);

  const dateOptions = useMemo(() => {
    if (!availability?.inZone) return [];
    const seen = new Map<string, string>();
    for (const s of availability.slots) {
      if (!seen.has(s.date)) seen.set(s.date, s.dateLabel);
    }
    return Array.from(seen.entries()).map(([date, dateLabel]) => ({ date, dateLabel }));
  }, [availability]);

  const slotsForSelectedDate = useMemo(() => {
    if (!availability?.inZone || !selectedDate) return [];
    return availability.slots.filter((s) => s.date === selectedDate);
  }, [availability, selectedDate]);

  const selectedSlot = useMemo(() => {
    if (!availability?.inZone) return null;
    return (
      availability.slots.find(
        (s) => s.date === selectedDate && s.startTime === selectedStartTime
      ) ?? null
    );
  }, [availability, selectedDate, selectedStartTime]);

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setErrorMsg("Please upload a JPG, PNG, or WebP photo.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg("Coat photo must be 5 MB or smaller.");
      return;
    }

    setUploadingPhoto(true);
    try {
      const fd = new FormData();
      fd.append("tenantSlug", tenant.slug);
      fd.append("file", file);
      const res = await fetch("/api/uploads/coat-photo", {
        method: "POST",
        body: fd,
      });
      const data = (await res.json()) as { ok: boolean; url?: string; error?: string };
      if (!res.ok || !data.ok || !data.url) {
        throw new Error(data.error || "Could not upload photo.");
      }
      setCoatPhotoUrl(data.url);
      setCoatPhotoName(file.name);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Photo upload failed.");
    } finally {
      setUploadingPhoto(false);
    }
  }

  function handleContinueFromStep1() {
    setErrorMsg(null);
    if (zip.length !== 5 || !availability) {
      setErrorMsg("Enter a 5-digit zip code to check your route day.");
      return;
    }
    if (availability.inZone && !selectedSlot) {
      setErrorMsg("Please choose an open date and time slot.");
      return;
    }
    setStep(2);
  }

  async function handleWaitlistSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    if (!ownerName.trim() || !ownerPhone.trim() || !petName.trim() || !breed.trim()) {
      setErrorMsg("Please complete your name, phone number, pet name, and breed.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantSlug: tenant.slug,
          zip,
          ownerName: ownerName.trim(),
          ownerPhone: ownerPhone.trim(),
          ownerEmail: ownerEmail.trim() || undefined,
          petName: petName.trim(),
          breed: breed.trim(),
          dogSize,
          coatCondition,
          coatPhotoUrl: coatPhotoUrl ?? undefined,
          smsConsent,
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        status?: string;
        waitlistId?: string;
        zip?: string;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Could not join the waitlist.");
      }
      setWaitlisted({
        waitlistId: data.waitlistId ?? "",
        zip: data.zip ?? zip,
        message:
          data.message ??
          `We added ${petName.trim()} to our priority waitlist for zip ${zip}.`,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Waitlist submission failed.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleContinueFromStep2(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    if (!availability?.inZone) {
      void handleWaitlistSubmit(e);
      return;
    }
    if (!ownerName.trim() || !ownerPhone.trim() || !petName.trim() || !breed.trim()) {
      setErrorMsg("Please fill out your name, phone number, pet name, and breed.");
      return;
    }
    if (streetAddress.trim().length < 5) {
      setErrorMsg("Please enter the street address where the van should park.");
      return;
    }
    setStep(3);
  }

  async function handleConfirmBooking(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    if (!selectedSlot) {
      setErrorMsg("Please pick an open time slot in Step 1.");
      setStep(1);
      return;
    }
    if (!policyAccepted) {
      setErrorMsg("Please accept the 24-hour cancellation policy to lock your spot.");
      return;
    }

    setSubmitting(true);
    try {
      let stripeCustomerId: string | undefined;
      let stripeSetupIntentId: string | undefined;

      if (stripeEnabled) {
        const stripe = stripeRef.current;
        const card = cardElementRef.current;
        if (!stripe || !card) {
          throw new Error("Secure card form is still loading. Please wait a second.");
        }

        const siRes = await fetch("/api/stripe/setup-intent", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tenantSlug: tenant.slug,
            ownerName: ownerName.trim(),
            ownerPhone: ownerPhone.trim(),
            ownerEmail: ownerEmail.trim() || undefined,
          }),
        });
        const siData = (await siRes.json()) as {
          ok: boolean;
          clientSecret?: string;
          customerId?: string;
          setupIntentId?: string;
          error?: string;
        };
        if (!siRes.ok || !siData.ok || !siData.clientSecret) {
          throw new Error(siData.error || "Could not initialize card verification.");
        }

        const setupResult = await stripe.confirmCardSetup(siData.clientSecret, {
          payment_method: {
            card,
            billing_details: {
              name: ownerName.trim(),
              phone: ownerPhone.trim(),
              email: ownerEmail.trim() || undefined,
            },
          },
        });

        if (setupResult.error) {
          throw new Error(setupResult.error.message || "Card verification failed.");
        }

        stripeCustomerId = siData.customerId;
        stripeSetupIntentId = setupResult.setupIntent?.id || siData.setupIntentId;
      }

      const bkRes = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantSlug: tenant.slug,
          zip,
          ownerName: ownerName.trim(),
          ownerPhone: ownerPhone.trim(),
          ownerEmail: ownerEmail.trim() || undefined,
          streetAddress: streetAddress.trim(),
          petName: petName.trim(),
          breed: breed.trim(),
          dogSize,
          coatCondition,
          coatPhotoUrl: coatPhotoUrl ?? undefined,
          scheduledDate: selectedSlot.date,
          startTime: selectedSlot.startTime,
          policyAccepted: true,
          policyText,
          smsConsent,
          stripeCustomerId,
          stripeSetupIntentId,
        }),
      });
      const bkData = (await bkRes.json()) as {
        ok: boolean;
        booking?: ConfirmedBooking;
        zone?: PublicRouteZone;
        slot?: AvailableSlot;
        error?: string;
      };
      if (!bkRes.ok || !bkData.ok || !bkData.booking) {
        throw new Error(bkData.error || "Could not complete booking.");
      }

      setConfirmed({
        booking: bkData.booking,
        zone: bkData.zone,
        slotLabel: `${selectedSlot.dateLabel} · ${selectedSlot.label} - ${selectedSlot.endLabel}`,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not complete booking.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#faf8f4] text-[#1c2420] flex flex-col">
      {/* Compact Brand Header */}
      <header className="border-b border-[#e6e0d5] bg-[#faf8f4]/95 backdrop-blur sticky top-0 z-20">
        <div className="mx-auto flex w-full max-w-xl items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1b4332] text-white shadow-xs">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="truncate font-[family-name:var(--font-fraunces)] text-base font-semibold text-[#1b4332]">
                {tenant.businessName}
              </p>
              <p className="truncate text-xs text-[#5a655f]">{tenant.area}</p>
            </div>
          </div>
          <span className="shrink-0 rounded-full bg-[#e8f2ec] px-2.5 py-1 text-[11px] font-semibold text-[#1b4332]">
            30-Sec Booking
          </span>
        </div>
      </header>

      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-6 space-y-5">
        {/* Waitlist Confirmed State */}
        {waitlisted ? (
          <section className="animate-slide-up rounded-3xl border border-[#f3d49c] bg-white p-6 text-center shadow-xs space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#fef6e7] text-[#b45309]">
              <MapPin className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="font-[family-name:var(--font-fraunces)] text-2xl font-semibold text-[#1c2420]">
              You&apos;re on the Priority Waitlist
            </h1>
            <p className="text-sm leading-relaxed text-[#5a655f]">{waitlisted.message}</p>
            <p className="rounded-xl bg-[#faf8f4] border border-[#e6e0d5] px-3 py-2 text-xs text-[#5a655f]">
              Zip <strong className="text-[#1c2420]">{waitlisted.zip}</strong> · No card held or charged.
            </p>
            <button
              type="button"
              onClick={() => {
                setWaitlisted(null);
                setStep(1);
              }}
              className="min-h-[44px] w-full rounded-xl border border-[#d7d0c3] bg-white px-4 py-2.5 text-sm font-semibold text-[#1c2420] hover:bg-[#f3efe7]"
            >
              Check a Different Zip Code
            </button>
          </section>
        ) : confirmed ? (
          /* Booking Confirmed State */
          <section className="animate-slide-up rounded-3xl border border-[#c7dfd0] bg-white p-6 shadow-xs space-y-5">
            <div className="text-center space-y-2">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#e8f2ec] text-[#1b4332]">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </div>
              <h1 className="font-[family-name:var(--font-fraunces)] text-2xl font-semibold text-[#1b4332]">
                {confirmed.booking.pet_name}&apos;s Spot Is Locked!
              </h1>
              <p className="text-sm text-[#5a655f]">{confirmed.slotLabel}</p>
            </div>

            <div className="rounded-2xl border border-[#e6e0d5] bg-[#faf8f4] p-4 space-y-2 text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-[#5a655f]">Booking Ref</span>
                <span className="font-mono font-semibold text-[#1b4332]">
                  {confirmed.booking.booking_ref}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#5a655f]">Estimate</span>
                <span className="font-semibold text-[#1c2420]">
                  ${confirmed.booking.estimate_low}–${confirmed.booking.estimate_high} (
                  {confirmed.booking.duration_minutes} min)
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#5a655f]">Coat</span>
                <span className="capitalize font-medium text-[#1c2420]">
                  {confirmed.booking.coat_condition}
                  {confirmed.booking.matting_surcharge > 0
                    ? ` (+$${confirmed.booking.matting_surcharge})`
                    : ""}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#5a655f]">Policy Ref</span>
                <span className="font-mono text-xs font-semibold text-[#1c2420]">
                  {confirmed.booking.policy_ref}
                </span>
              </div>
              {confirmed.booking.card_last4 && (
                <div className="flex justify-between gap-2">
                  <span className="text-[#5a655f]">Card on File</span>
                  <span className="font-mono text-xs text-[#1c2420]">
                    •••• {confirmed.booking.card_last4}
                  </span>
                </div>
              )}
            </div>

            <p className="text-center text-xs text-[#5a655f]">
              Need to reschedule? Please give at least 24 hours&apos; notice to avoid the $
              {tenant.rules.noShowFee} fee.
            </p>
          </section>
        ) : (
          <>
            {/* Intro + Progress */}
            <div className="space-y-3">
              <div>
                <h1 className="font-[family-name:var(--font-fraunces)] text-2xl font-semibold tracking-tight text-[#1b4332]">
                  {step === 1
                    ? "Check our van route in your neighborhood"
                    : step === 2
                      ? availability?.inZone
                        ? "Tell us about your dog & coat"
                        : "Join our neighborhood waitlist"
                      : "Policy & quick confirmation"}
                </h1>
                <p className="mt-1 text-sm text-[#5a655f]">
                  {step === 1
                    ? "Doorstep grooming grouped by route day so we arrive on time."
                    : step === 2
                      ? "A quick coat check prevents surprise delays and locked-in quotes."
                      : "No charge today — your spot is held with our 24-hour policy."}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2" aria-label="Booking progress">
                {[
                  { id: 1, label: "1. Route" },
                  { id: 2, label: availability?.inZone === false ? "2. Waitlist" : "2. Dog & Coat" },
                  { id: 3, label: "3. Confirm" },
                ].map((s) => (
                  <div
                    key={s.id}
                    className={`rounded-lg px-2 py-1.5 text-center text-xs font-semibold border ${
                      step === s.id
                        ? "border-[#1b4332] bg-[#1b4332] text-white"
                        : step > s.id
                          ? "border-[#c7dfd0] bg-[#e8f2ec] text-[#1b4332]"
                          : "border-[#e6e0d5] bg-white text-[#6a756f]"
                    }`}
                  >
                    {s.label}
                  </div>
                ))}
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-2xl border border-[#f2c6ac] bg-[#fdf2eb] px-4 py-3 text-xs font-medium text-[#9a4419]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* STEP 1: ZIP GATEKEEPER + SLOT PICKER */}
            {step === 1 && (
              <section className="animate-slide-up rounded-3xl border border-[#e6e0d5] bg-white p-5 shadow-xs space-y-5">
                <div className="space-y-2">
                  <label htmlFor="booking-zip" className="block text-sm font-semibold text-[#1c2420]">
                    Your 5-digit US zip code
                  </label>
                  <input
                    id="booking-zip"
                    type="text"
                    inputMode="numeric"
                    maxLength={5}
                    value={zip}
                    onChange={(e) => {
                      const nextZip = sanitizeZip(e.target.value);
                      setZip(nextZip);
                      if (nextZip.length !== 5) {
                        setAvailability(null);
                        setSelectedDate("");
                        setSelectedStartTime("");
                      }
                    }}
                    placeholder="e.g. 33401"
                    className="min-h-[48px] w-full rounded-xl border border-[#d7d0c3] px-3.5 py-2.5 text-base font-medium tracking-wide text-[#1c2420] focus:border-[#1b4332] focus:outline-none focus:ring-2 focus:ring-[#1b4332]/20"
                  />

                  {tenant.zones.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <span className="text-[11px] font-medium text-[#5a655f] self-center mr-1">
                        Active zips:
                      </span>
                      {tenant.zones.slice(0, 6).map((z) => (
                        <button
                          key={z.zip}
                          type="button"
                          onClick={() => setZip(z.zip)}
                          className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                            zip === z.zip
                              ? "bg-[#1b4332] text-white"
                              : "bg-[#f3efe7] text-[#1c2420] hover:bg-[#e8f2ec]"
                          }`}
                        >
                          {z.zip} · {z.serviceDay.slice(0, 3)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {checkingZip && (
                  <div className="flex items-center gap-2 text-xs font-medium text-[#5a655f]">
                    <Loader2 className="h-4 w-4 animate-spin text-[#1b4332]" />
                    Checking van route days...
                  </div>
                )}

                {!checkingZip && availability && availability.inZone && availability.zone && (
                  <div className="space-y-4">
                    <div className="rounded-2xl border border-[#cfe1d6] bg-[#e8f2ec] p-3.5 text-xs text-[#1b4332] flex items-start gap-2.5">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <div>
                        <p className="font-semibold">
                          We&apos;re in {availability.zone.city} every {availability.zone.serviceDay}!
                        </p>
                        <p className="mt-0.5 text-[#2d5a45]">
                          Arrival window: {availability.zone.windowLabel}
                        </p>
                      </div>
                    </div>

                    {dateOptions.length === 0 ? (
                      <p className="rounded-xl border border-[#f3d49c] bg-[#fef6e7] p-3 text-xs text-[#92400e]">
                        Our upcoming {availability.zone.serviceDay} spots are currently full. Try
                        another dog size or check back soon.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        <div className="space-y-1.5">
                          <p className="text-xs font-semibold text-[#1c2420]">Pick a day</p>
                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                            {dateOptions.map((d) => {
                              const active = selectedDate === d.date;
                              return (
                                <button
                                  key={d.date}
                                  type="button"
                                  aria-pressed={active}
                                  onClick={() => {
                                    setSelectedDate(d.date);
                                    const firstSlot = availability.slots.find(
                                      (s) => s.date === d.date
                                    );
                                    setSelectedStartTime(firstSlot?.startTime ?? "");
                                    setSlotNotice(null);
                                  }}
                                  className={`min-h-[44px] rounded-xl border px-2 py-2 text-xs font-semibold transition ${
                                    active
                                      ? "border-[#1b4332] bg-[#1b4332] text-white"
                                      : "border-[#d7d0c3] bg-white text-[#1c2420] hover:border-[#1b4332]"
                                  }`}
                                >
                                  {d.dateLabel}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <p className="text-xs font-semibold text-[#1c2420]">Pick a start time</p>
                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                            {slotsForSelectedDate.map((s) => {
                              const active = selectedStartTime === s.startTime;
                              return (
                                <button
                                  key={`${s.date}-${s.startTime}`}
                                  type="button"
                                  aria-pressed={active}
                                  onClick={() => {
                                    setSelectedStartTime(s.startTime);
                                    setSlotNotice(null);
                                  }}
                                  className={`min-h-[48px] rounded-xl border px-3 py-2 text-left transition ${
                                    active
                                      ? "border-[#1b4332] bg-[#e8f2ec] text-[#1b4332] ring-1 ring-[#1b4332]"
                                      : "border-[#d7d0c3] bg-white text-[#1c2420] hover:border-[#1b4332]"
                                  }`}
                                >
                                  <span className="block text-sm font-semibold">{s.label}</span>
                                  <span className="block text-[11px] text-[#5a655f]">
                                    {s.spotsLeft} spot{s.spotsLeft === 1 ? "" : "s"} left
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {!checkingZip && availability && !availability.inZone && (
                  <div className="rounded-2xl border border-[#f3d49c] bg-[#fef6e7] p-4 space-y-1.5 text-xs text-[#92400e]">
                    <p className="font-semibold flex items-center gap-1.5">
                      <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
                      Zip {availability.zip} is outside our regular van loop.
                    </p>
                    <p className="leading-relaxed">
                      We keep drives clustered so we stay on time for every pup — join our waitlist
                      in 20 seconds and we&apos;ll text you first when we add a day near you.
                    </p>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleContinueFromStep1}
                  disabled={
                    checkingZip ||
                    !availability ||
                    (availability.inZone && !selectedSlot)
                  }
                  className="min-h-[48px] inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1b4332] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#143326] disabled:opacity-50"
                >
                  <span>
                    {availability?.inZone === false ? "Join Priority Waitlist" : "Continue to Dog & Coat"}
                  </span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </section>
            )}

            {/* STEP 2: OWNER, DOG DETAILS & COAT PHOTO */}
            {step === 2 && (
              <form
                onSubmit={handleContinueFromStep2}
                className="animate-slide-up rounded-3xl border border-[#e6e0d5] bg-white p-5 shadow-xs space-y-4"
              >
                {slotNotice && (
                  <div className="rounded-xl border border-[#f3d49c] bg-[#fef6e7] px-3 py-2 text-xs text-[#92400e]">
                    {slotNotice}
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="owner-name" className="block text-xs font-semibold text-[#1c2420]">
                      Your Name *
                    </label>
                    <input
                      id="owner-name"
                      required
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      placeholder="Sarah Miller"
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-[#d7d0c3] px-3 text-sm focus:border-[#1b4332] focus:outline-none focus:ring-2 focus:ring-[#1b4332]/20"
                    />
                  </div>
                  <div>
                    <label htmlFor="owner-phone" className="block text-xs font-semibold text-[#1c2420]">
                      Mobile Phone *
                    </label>
                    <input
                      id="owner-phone"
                      type="tel"
                      required
                      value={ownerPhone}
                      onChange={(e) => setOwnerPhone(e.target.value)}
                      placeholder="(561) 555-0194"
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-[#d7d0c3] px-3 text-sm focus:border-[#1b4332] focus:outline-none focus:ring-2 focus:ring-[#1b4332]/20"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="owner-email" className="block text-xs font-semibold text-[#1c2420]">
                    Email (optional receipt)
                  </label>
                  <input
                    id="owner-email"
                    type="email"
                    value={ownerEmail}
                    onChange={(e) => setOwnerEmail(e.target.value)}
                    placeholder="sarah@example.com"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-[#d7d0c3] px-3 text-sm focus:border-[#1b4332] focus:outline-none focus:ring-2 focus:ring-[#1b4332]/20"
                  />
                </div>

                {availability?.inZone && (
                  <div>
                    <label htmlFor="street-address" className="block text-xs font-semibold text-[#1c2420]">
                      Street Address (van driveway spot) *
                    </label>
                    <input
                      id="street-address"
                      required
                      value={streetAddress}
                      onChange={(e) => setStreetAddress(e.target.value)}
                      placeholder="123 Palm Ave"
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-[#d7d0c3] px-3 text-sm focus:border-[#1b4332] focus:outline-none focus:ring-2 focus:ring-[#1b4332]/20"
                    />
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="pet-name" className="block text-xs font-semibold text-[#1c2420]">
                      Dog&apos;s Name *
                    </label>
                    <input
                      id="pet-name"
                      required
                      value={petName}
                      onChange={(e) => setPetName(e.target.value)}
                      placeholder="Bella"
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-[#d7d0c3] px-3 text-sm focus:border-[#1b4332] focus:outline-none focus:ring-2 focus:ring-[#1b4332]/20"
                    />
                  </div>
                  <div>
                    <label htmlFor="pet-breed" className="block text-xs font-semibold text-[#1c2420]">
                      Breed *
                    </label>
                    <input
                      id="pet-breed"
                      required
                      value={breed}
                      onChange={(e) => setBreed(e.target.value)}
                      placeholder="Goldendoodle"
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-[#d7d0c3] px-3 text-sm focus:border-[#1b4332] focus:outline-none focus:ring-2 focus:ring-[#1b4332]/20"
                    />
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-semibold text-[#1c2420] mb-1.5">Dog Size</span>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: "small", label: "Small", sub: "Under 25 lb" },
                        { id: "medium", label: "Medium", sub: "26–50 lb" },
                        { id: "large", label: "XL / Doodle", sub: "50+ lb" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={dogSize === opt.id}
                        onClick={() => setDogSize(opt.id)}
                        className={`min-h-[52px] rounded-xl border px-2 py-2 text-center transition ${
                          dogSize === opt.id
                            ? "border-[#1b4332] bg-[#1b4332] text-white"
                            : "border-[#d7d0c3] bg-white text-[#1c2420] hover:border-[#1b4332]"
                        }`}
                      >
                        <span className="block text-xs font-semibold">{opt.label}</span>
                        <span
                          className={`block text-[10px] ${
                            dogSize === opt.id ? "text-[#d5e7dc]" : "text-[#5a655f]"
                          }`}
                        >
                          {opt.sub}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-semibold text-[#1c2420] mb-1.5">
                    Coat Condition (honest check prevents delays)
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: "maintained", label: "Maintained" },
                        { id: "tangled", label: "Light Tangles" },
                        { id: "matted", label: "Matted" },
                      ] as const
                    ).map((opt) => {
                      const active = coatCondition === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setCoatCondition(opt.id)}
                          className={`min-h-[44px] rounded-xl border px-2 py-2 text-xs font-semibold transition ${
                            active
                              ? opt.id === "matted"
                                ? "border-[#c86d3b] bg-[#c86d3b] text-white"
                                : "border-[#1b4332] bg-[#1b4332] text-white"
                              : "border-[#d7d0c3] bg-white text-[#1c2420] hover:border-[#1b4332]"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Live Quote Strip */}
                <div className="rounded-2xl border border-[#cfe1d6] bg-[#e8f2ec]/70 p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#426653]">
                      Estimated Quote
                    </p>
                    <p className="font-[family-name:var(--font-fraunces)] text-xl font-semibold text-[#1b4332]">
                      ${estimate.low}–${estimate.high}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="inline-flex items-center gap-1 text-xs font-semibold text-[#1c2420]">
                      <Clock className="h-3.5 w-3.5 text-[#1b4332]" aria-hidden="true" />
                      {estimate.durationMinutes} min block
                    </p>
                    <p
                      className={`text-[11px] font-medium ${
                        estimate.surcharge > 0 ? "text-[#a4491d]" : "text-[#5a655f]"
                      }`}
                    >
                      {estimate.bufferLabel}
                    </p>
                  </div>
                </div>

                {/* Coat Photo Upload */}
                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-[#1c2420]">
                    Coat Photo (recommended — JPG, PNG, or WebP)
                  </span>
                  {coatPhotoUrl ? (
                    <div className="flex items-center gap-3 rounded-xl border border-[#cfe1d6] bg-[#faf8f4] p-2.5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={coatPhotoUrl}
                        alt="Uploaded dog coat"
                        className="h-14 w-14 rounded-lg object-cover border border-[#e6e0d5]"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-[#1c2420]">
                          {coatPhotoName || "Coat photo uploaded"}
                        </p>
                        <p className="text-[11px] text-[#1b4332]">Saved for your groomer</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setCoatPhotoUrl(null);
                          setCoatPhotoName(null);
                          if (fileInputRef.current) fileInputRef.current.value = "";
                        }}
                        aria-label="Remove coat photo"
                        className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-[#5a655f] hover:bg-[#ebe5da]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={uploadingPhoto}
                      onClick={() => fileInputRef.current?.click()}
                      className="min-h-[52px] flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#bfb7a8] bg-[#faf8f4] px-4 py-3 text-xs font-semibold text-[#1c2420] hover:border-[#1b4332] hover:text-[#1b4332] disabled:opacity-60"
                    >
                      {uploadingPhoto ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Uploading coat photo...
                        </>
                      ) : (
                        <>
                          <ImagePlus className="h-4 w-4" aria-hidden="true" />
                          Upload quick photo of your dog&apos;s coat
                        </>
                      )}
                    </button>
                  )}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handlePhotoUpload}
                    className="sr-only"
                  />
                </div>

                {/* Unchecked-by-default SMS opt-in for waitlist submissions */}
                {!availability?.inZone && (
                  <label className="flex items-start gap-2.5 text-xs leading-relaxed text-[#4a544e] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={smsConsent}
                      onChange={(e) => setSmsConsent(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-[#c7bfb1] accent-[#1b4332]"
                    />
                    <span>
                      Optional: I agree to receive waitlist &amp; route updates by text from{" "}
                      {tenant.businessName}. Msg &amp; data rates may apply. Reply STOP to opt out.
                    </span>
                  </label>
                )}

                <div className="flex gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="min-h-[48px] inline-flex items-center justify-center gap-1 rounded-xl border border-[#d7d0c3] bg-white px-4 text-sm font-semibold text-[#1c2420] hover:bg-[#f3efe7]"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={submitting || uploadingPhoto}
                    className="min-h-[48px] flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-[#1b4332] px-4 text-sm font-semibold text-white hover:bg-[#143326] disabled:opacity-60"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Saving...
                      </>
                    ) : availability?.inZone ? (
                      <>
                        Continue to Policy
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </>
                    ) : (
                      "Save Me on Waitlist"
                    )}
                  </button>
                </div>
              </form>
            )}

            {/* STEP 3: POLICY ACCEPTANCE, A2P SMS CONSENT & STRIPE CARD LOCK */}
            {step === 3 && availability?.inZone && (
              <form
                onSubmit={handleConfirmBooking}
                className="animate-slide-up rounded-3xl border border-[#e6e0d5] bg-white p-5 shadow-xs space-y-4"
              >
                <div className="rounded-2xl border border-[#e6e0d5] bg-[#faf8f4] p-4 space-y-1.5 text-xs">
                  <p className="font-semibold text-[#1b4332] text-sm">
                    {petName} ({breed}) · ${estimate.low}–${estimate.high}
                  </p>
                  <p className="text-[#4a544e]">
                    {selectedSlot
                      ? `${selectedSlot.dateLabel} · ${selectedSlot.label} – ${selectedSlot.endLabel} (${estimate.durationMinutes} min)`
                      : "No slot selected"}
                  </p>
                  <p className="text-[#5a655f]">
                    {streetAddress}, {zip} · Coat: <span className="capitalize">{coatCondition}</span>
                    {coatPhotoUrl ? " + photo" : ""}
                  </p>
                </div>

                {/* Stripe Card-on-File */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1c2420]">
                      <CreditCard className="h-4 w-4 text-[#1b4332]" aria-hidden="true" />
                      Card on File (No Charge Today)
                    </span>
                    <span className="rounded-full bg-[#f3efe7] px-2 py-0.5 text-[10px] font-semibold text-[#5a655f]">
                      {stripeEnabled ? "Secured by Stripe" : "Test Mode"}
                    </span>
                  </div>

                  {stripeEnabled ? (
                    <div className="space-y-1.5">
                      <div
                        ref={cardMountRef}
                        className="min-h-[48px] rounded-xl border border-[#d7d0c3] bg-white px-3.5 py-3.5 focus-within:border-[#1b4332] focus-within:ring-2 focus-within:ring-[#1b4332]/20"
                      />
                      {!stripeReady && (
                        <p className="text-[11px] text-[#5a655f]">Loading secure card input...</p>
                      )}
                      {cardError && <p className="text-[11px] text-[#b23b1e]">{cardError}</p>}
                    </div>
                  ) : (
                    <p className="rounded-xl border border-[#e6e0d5] bg-[#faf8f4] p-3 text-xs leading-relaxed text-[#5a655f]">
                      Stripe keys are not added yet — submitting saves this booking in Supabase with
                      timestamped policy proof without charging a card.
                    </p>
                  )}
                </div>

                {/* Required 24h cancellation policy */}
                <label className="flex items-start gap-2.5 rounded-xl border border-[#e6e0d5] bg-[#faf8f4] p-3 text-xs leading-relaxed text-[#1c2420] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={policyAccepted}
                    onChange={(e) => setPolicyAccepted(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-[#c7bfb1] accent-[#1b4332]"
                  />
                  <span>
                    <ShieldCheck
                      className="inline h-3.5 w-3.5 mr-1 text-[#1b4332] -mt-0.5"
                      aria-hidden="true"
                    />
                    {policyText}
                  </span>
                </label>

                {/* Mandatory unchecked-by-default A2P 10DLC SMS opt-in */}
                <label className="flex items-start gap-2.5 px-1 text-xs leading-relaxed text-[#4a544e] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={smsConsent}
                    onChange={(e) => setSmsConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-[#c7bfb1] accent-[#1b4332]"
                  />
                  <span>
                    Optional: I agree to receive appointment confirmations &amp; arrival reminders by
                    SMS from {tenant.businessName}. Message frequency varies. Msg &amp; data rates
                    may apply. Reply <strong>STOP</strong> to opt out or <strong>HELP</strong> for
                    help.
                  </span>
                </label>

                <div className="flex gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="min-h-[48px] inline-flex items-center justify-center gap-1 rounded-xl border border-[#d7d0c3] bg-white px-4 text-sm font-semibold text-[#1c2420] hover:bg-[#f3efe7]"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={submitting || !policyAccepted || (stripeEnabled && !stripeReady)}
                    className="min-h-[48px] flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-[#1b4332] px-4 text-sm font-semibold text-white hover:bg-[#143326] disabled:opacity-60"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Confirming slot...
                      </>
                    ) : (
                      <>
                        <CalendarCheck className="h-4 w-4" aria-hidden="true" />
                        Lock My Grooming Spot
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </>
        )}
      </main>

      {/* Compliance Footer Required for US A2P 10DLC */}
      <footer className="border-t border-[#e6e0d5] bg-[#faf8f4] py-5 px-4">
        <div className="mx-auto flex w-full max-w-xl flex-wrap items-center justify-between gap-2 text-xs text-[#5a655f]">
          <span>{tenant.businessName} · Mobile Pet Grooming</span>
          <div className="flex items-center gap-4">
            <Link href="/privacy" className="underline hover:text-[#1b4332]">
              Privacy Policy
            </Link>
            <Link href="/terms" className="underline hover:text-[#1b4332]">
              Terms &amp; Cancellation
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

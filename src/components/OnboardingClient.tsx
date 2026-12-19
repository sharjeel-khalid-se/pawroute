"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  MapPin,
  PhoneForwarded,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";

interface ZoneDraft {
  id: string;
  zip: string;
  city: string;
  serviceDay: string;
  windowLabel: string;
}

interface OnboardResult {
  tenant: {
    slug: string;
    businessName: string;
    ownerName: string;
    area: string;
    timezone: string;
    a2pStatus: string;
  };
  zonesCount: number;
  bookingUrl: string;
  vanUrl: string;
  icsUrl: string;
  callForwardingCodes: {
    verizon: string;
    att: string;
    tmobile: string;
  };
}

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

const US_TIMEZONES = [
  { value: "America/New_York", label: "Eastern (New York / Miami / Raleigh)" },
  { value: "America/Chicago", label: "Central (Austin / Houston / Dallas)" },
  { value: "America/Denver", label: "Mountain (Boise / Denver)" },
  { value: "America/Phoenix", label: "Arizona (Phoenix — no DST)" },
  { value: "America/Los_Angeles", label: "Pacific (San Diego / LA / Tracy)" },
] as const;

function toSlugPreview(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export function OnboardingClient() {
  const [businessName, setBusinessName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEditedManually, setSlugEditedManually] = useState(false);
  const [ownerName, setOwnerName] = useState("");
  const [ownerPhone, setOwnerPhone] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [area, setArea] = useState("");
  const [timezone, setTimezone] = useState("America/New_York");
  const [planTier, setPlanTier] = useState<"pilot_297" | "standard_597">("pilot_297");

  // Pricing & buffers
  const [smallLow, setSmallLow] = useState(85);
  const [smallHigh, setSmallHigh] = useState(105);
  const [smallMins, setSmallMins] = useState(75);
  const [medLow, setMedLow] = useState(110);
  const [medHigh, setMedHigh] = useState(135);
  const [medMins, setMedMins] = useState(90);
  const [largeLow, setLargeLow] = useState(155);
  const [largeHigh, setLargeHigh] = useState(205);
  const [largeMins, setLargeMins] = useState(120);
  const [mattedFee, setMattedFee] = useState(35);
  const [mattedMins, setMattedMins] = useState(45);
  const [noShowFee, setNoShowFee] = useState(50);
  const [maxDogsPerDay, setMaxDogsPerDay] = useState(5);

  // Route zones
  const [zones, setZones] = useState<ZoneDraft[]>([
    { id: "z1", zip: "", city: "", serviceDay: "Tuesday", windowLabel: "9:30 AM - 2:30 PM" },
  ]);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [created, setCreated] = useState<OnboardResult | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  function addZoneRow() {
    setZones((prev) => [
      ...prev,
      {
        id: `z-${Date.now()}-${prev.length}`,
        zip: "",
        city: "",
        serviceDay: "Wednesday",
        windowLabel: "9:30 AM - 2:30 PM",
      },
    ]);
  }

  function updateZone(id: string, patch: Partial<ZoneDraft>) {
    setZones((prev) => prev.map((z) => (z.id === id ? { ...z, ...patch } : z)));
  }

  function removeZone(id: string) {
    setZones((prev) => (prev.length > 1 ? prev.filter((z) => z.id !== id) : prev));
  }

  function loadBoiseSample() {
    setBusinessName("Desert Dogs Mobile Grooming");
    if (!slugEditedManually) setSlug("desert-dogs-boise");
    setOwnerName("Maddison");
    setOwnerPhone("(208) 555-0142");
    setOwnerEmail("maddison@desertdogs.example.com");
    setArea("Boise & Meridian, ID");
    setTimezone("America/Denver");
    setZones([
      {
        id: "b1",
        zip: "83702",
        city: "North End / Downtown Boise, ID",
        serviceDay: "Tuesday",
        windowLabel: "10:00 AM - 2:00 PM",
      },
      {
        id: "b2",
        zip: "83706",
        city: "Southeast Boise, ID",
        serviceDay: "Wednesday",
        windowLabel: "10:00 AM - 2:00 PM",
      },
      {
        id: "b3",
        zip: "83642",
        city: "Meridian, ID",
        serviceDay: "Thursday",
        windowLabel: "9:30 AM - 1:30 PM",
      },
    ]);
  }

  async function copyText(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      setErrorMsg("Clipboard unavailable.");
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/tenants/onboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessName,
          slug: slug || undefined,
          ownerName,
          ownerPhone,
          ownerEmail,
          area,
          timezone,
          planTier,
          pricing: {
            small: { low: smallLow, high: smallHigh, mins: smallMins },
            medium: { low: medLow, high: medHigh, mins: medMins },
            large: { low: largeLow, high: largeHigh, mins: largeMins },
          },
          tangledFee: 15,
          tangledMins: 15,
          mattedFee,
          mattedMins,
          noShowFee,
          maxDogsPerDay,
          zones: zones.map((z) => ({
            zip: z.zip,
            city: z.city,
            serviceDay: z.serviceDay,
            windowLabel: z.windowLabel,
          })),
        }),
      });
      const data = (await res.json()) as { ok: boolean; error?: string } & Partial<OnboardResult>;
      if (!res.ok || !data.ok || !data.tenant) {
        throw new Error(data.error || "Could not launch van setup.");
      }

      setCreated({
        tenant: data.tenant,
        zonesCount: data.zonesCount ?? zones.length,
        bookingUrl: data.bookingUrl ?? "",
        vanUrl: data.vanUrl ?? "",
        icsUrl: data.icsUrl ?? "",
        callForwardingCodes: data.callForwardingCodes ?? {
          verizon: "",
          att: "",
          tmobile: "",
        },
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to save onboarding sheet.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#faf8f4] text-[#1c2420]">
      <header className="border-b border-[#e6e0d5] bg-[#faf8f4]/95 backdrop-blur sticky top-0 z-20">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1b4332] text-white">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <p className="font-[family-name:var(--font-fraunces)] text-base font-semibold text-[#1b4332]">
                PawRoute Setup Sheet
              </p>
              <p className="text-xs text-[#5a655f]">10-Minute Van Onboarding · Zero CRM Migration</p>
            </div>
          </div>

          <button
            type="button"
            onClick={loadBoiseSample}
            className="rounded-xl border border-[#d7d0c3] bg-white px-3 py-1.5 text-xs font-semibold text-[#1c2420] hover:bg-[#f3efe7]"
          >
            Fill Sample Van
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-7 sm:px-6 space-y-6">
        {created ? (
          <section className="animate-slide-up rounded-3xl border border-[#c7dfd0] bg-white p-6 sm:p-8 shadow-xs space-y-6">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#e8f2ec] text-[#1b4332]">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <h1 className="font-[family-name:var(--font-fraunces)] text-2xl font-semibold text-[#1b4332]">
                  {created.tenant.businessName} Is Live!
                </h1>
                <p className="text-sm text-[#5a655f]">
                  {created.zonesCount} route zip{created.zonesCount === 1 ? "" : "s"} active · Day-1
                  email fallback enabled while Twilio A2P 10DLC approves.
                </p>
              </div>
            </div>

            <div className="space-y-3">
              {[
                {
                  id: "book",
                  label: "1. Client 30-Sec Booking Link (put in IG bio & missed-call SMS)",
                  url: created.bookingUrl,
                },
                {
                  id: "van",
                  label: "2. Private Van Companion (bookmark on groomer's phone — keep secret)",
                  url: created.vanUrl,
                },
                {
                  id: "ics",
                  label: "3. Live .ics Calendar Subscription Feed (Apple / Google Calendar)",
                  url: created.icsUrl,
                },
              ].map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl border border-[#e6e0d5] bg-[#faf8f4] p-4 space-y-2"
                >
                  <p className="text-xs font-semibold text-[#1c2420]">{item.label}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="min-w-0 flex-1 break-all rounded-lg bg-white border border-[#e6e0d5] px-3 py-2 text-xs text-[#1b4332]">
                      {item.url}
                    </code>
                    <button
                      type="button"
                      onClick={() => void copyText(item.id, item.url)}
                      className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-[#d7d0c3] bg-white px-3 text-xs font-semibold text-[#1c2420] hover:bg-[#e8f2ec]"
                    >
                      {copiedKey === item.id ? (
                        <Check className="h-3.5 w-3.5 text-[#1b4332]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedKey === item.id ? "Copied" : "Copy"}
                    </button>
                    {item.id !== "ics" && (
                      <Link
                        href={item.url.replace(/^https?:\/\/[^/]+/, "")}
                        className="min-h-[38px] inline-flex items-center gap-1 rounded-xl bg-[#1b4332] px-3 text-xs font-semibold text-white hover:bg-[#143326]"
                      >
                        Open
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-2xl border border-[#f2c6ac] bg-[#fdf2eb] p-4 space-y-2">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-[#9a4419]">
                <PhoneForwarded className="h-4 w-4" aria-hidden="true" />
                Conditional Call-Forwarding Setup (when groomer can&apos;t answer inside the van)
              </p>
              <ul className="space-y-1 text-xs text-[#6f3518]">
                <li>
                  <strong>Verizon:</strong> {created.callForwardingCodes.verizon}
                </li>
                <li>
                  <strong>AT&amp;T:</strong> {created.callForwardingCodes.att}
                </li>
                <li>
                  <strong>T-Mobile:</strong> {created.callForwardingCodes.tmobile}
                </li>
              </ul>
            </div>

            <button
              type="button"
              onClick={() => setCreated(null)}
              className="min-h-[44px] rounded-xl border border-[#d7d0c3] bg-white px-5 text-xs font-semibold text-[#1c2420] hover:bg-[#f3efe7]"
            >
              Onboard Another Van
            </button>
          </section>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6">
            <div>
              <h1 className="font-[family-name:var(--font-fraunces)] text-2xl sm:text-3xl font-semibold text-[#1b4332]">
                Launch a Solo Van in 10 Minutes
              </h1>
              <p className="mt-1 text-sm text-[#5a655f]">
                Fill out one sheet — automatically generates the client booking portal, private van
                schedule, and live `.ics` calendar feed.
              </p>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-2xl border border-[#f2c6ac] bg-[#fdf2eb] px-4 py-3 text-xs font-medium text-[#9a4419]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Section 1: Business & Contact */}
            <section className="rounded-3xl border border-[#e6e0d5] bg-white p-5 sm:p-6 shadow-xs space-y-4">
              <h2 className="text-sm font-semibold text-[#1b4332]">1. Van &amp; Owner Details</h2>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="ob-biz" className="block text-xs font-semibold text-[#1c2420]">
                    Business Name *
                  </label>
                  <input
                    id="ob-biz"
                    required
                    value={businessName}
                    onChange={(e) => {
                      const v = e.target.value;
                      setBusinessName(v);
                      if (!slugEditedManually) setSlug(toSlugPreview(v));
                    }}
                    placeholder="Desert Dogs Mobile Grooming"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-[#d7d0c3] px-3 text-sm focus:border-[#1b4332] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="ob-slug" className="block text-xs font-semibold text-[#1c2420]">
                    Booking Link Slug *
                  </label>
                  <div className="mt-1 flex items-center rounded-xl border border-[#d7d0c3] bg-[#faf8f4] overflow-hidden">
                    <span className="px-2.5 text-xs text-[#5a655f]">/book/</span>
                    <input
                      id="ob-slug"
                      required
                      value={slug}
                      onChange={(e) => {
                        setSlugEditedManually(true);
                        setSlug(toSlugPreview(e.target.value));
                      }}
                      placeholder="desert-dogs-boise"
                      className="min-h-[44px] w-full bg-white px-2.5 text-sm focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="ob-owner" className="block text-xs font-semibold text-[#1c2420]">
                    Owner First Name *
                  </label>
                  <input
                    id="ob-owner"
                    required
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    placeholder="Maddison"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-[#d7d0c3] px-3 text-sm focus:border-[#1b4332] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="ob-phone" className="block text-xs font-semibold text-[#1c2420]">
                    Owner Cell (10-digit US) *
                  </label>
                  <input
                    id="ob-phone"
                    type="tel"
                    required
                    value={ownerPhone}
                    onChange={(e) => setOwnerPhone(e.target.value)}
                    placeholder="(208) 555-0142"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-[#d7d0c3] px-3 text-sm focus:border-[#1b4332] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="ob-email" className="block text-xs font-semibold text-[#1c2420]">
                    Owner Email (Day-1 missed call alerts) *
                  </label>
                  <input
                    id="ob-email"
                    type="email"
                    required
                    value={ownerEmail}
                    onChange={(e) => setOwnerEmail(e.target.value)}
                    placeholder="owner@mobilegroomer.com"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-[#d7d0c3] px-3 text-sm focus:border-[#1b4332] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="ob-area" className="block text-xs font-semibold text-[#1c2420]">
                    Metro / Area Shown to Clients *
                  </label>
                  <input
                    id="ob-area"
                    required
                    value={area}
                    onChange={(e) => setArea(e.target.value)}
                    placeholder="Boise & Meridian, ID"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-[#d7d0c3] px-3 text-sm focus:border-[#1b4332] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="ob-tz" className="block text-xs font-semibold text-[#1c2420]">
                    Time Zone
                  </label>
                  <select
                    id="ob-tz"
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-[#d7d0c3] bg-white px-3 text-sm focus:border-[#1b4332] focus:outline-none"
                  >
                    {US_TIMEZONES.map((tz) => (
                      <option key={tz.value} value={tz.value}>
                        {tz.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="ob-plan" className="block text-xs font-semibold text-[#1c2420]">
                    Offer Plan Tier
                  </label>
                  <select
                    id="ob-plan"
                    value={planTier}
                    onChange={(e) =>
                      setPlanTier(e.target.value as "pilot_297" | "standard_597")
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-[#d7d0c3] bg-white px-3 text-sm focus:border-[#1b4332] focus:outline-none"
                  >
                    <option value="pilot_297">Founding Pilot ($297 setup + $97/mo)</option>
                    <option value="standard_597">Standard Offer ($597-$997 + $149/mo)</option>
                  </select>
                </div>
              </div>
            </section>

            {/* Section 2: Pricing & Matting Buffer */}
            <section className="rounded-3xl border border-[#e6e0d5] bg-white p-5 sm:p-6 shadow-xs space-y-4">
              <h2 className="text-sm font-semibold text-[#1b4332]">
                2. Pricing Ranges, Matting Buffer &amp; No-Show Policy
              </h2>

              <div className="grid gap-3 sm:grid-cols-3">
                {[
                  {
                    label: "Small (<25 lb)",
                    low: smallLow,
                    setLow: setSmallLow,
                    high: smallHigh,
                    setHigh: setSmallHigh,
                    mins: smallMins,
                    setMins: setSmallMins,
                  },
                  {
                    label: "Medium (26–50 lb)",
                    low: medLow,
                    setLow: setMedLow,
                    high: medHigh,
                    setHigh: setMedHigh,
                    mins: medMins,
                    setMins: setMedMins,
                  },
                  {
                    label: "XL / Doodle (50+ lb)",
                    low: largeLow,
                    setLow: setLargeLow,
                    high: largeHigh,
                    setHigh: setLargeHigh,
                    mins: largeMins,
                    setMins: setLargeMins,
                  },
                ].map((tier) => (
                  <div
                    key={tier.label}
                    className="rounded-2xl border border-[#e6e0d5] bg-[#faf8f4] p-3.5 space-y-2"
                  >
                    <p className="text-xs font-semibold text-[#1c2420]">{tier.label}</p>
                    <div className="grid grid-cols-3 gap-1.5 text-xs">
                      <label>
                        <span className="text-[10px] text-[#5a655f]">Low $</span>
                        <input
                          type="number"
                          min={30}
                          max={500}
                          value={tier.low}
                          onChange={(e) => tier.setLow(Number(e.target.value))}
                          className="mt-0.5 w-full rounded-lg border border-[#d7d0c3] bg-white px-2 py-1.5"
                        />
                      </label>
                      <label>
                        <span className="text-[10px] text-[#5a655f]">High $</span>
                        <input
                          type="number"
                          min={30}
                          max={600}
                          value={tier.high}
                          onChange={(e) => tier.setHigh(Number(e.target.value))}
                          className="mt-0.5 w-full rounded-lg border border-[#d7d0c3] bg-white px-2 py-1.5"
                        />
                      </label>
                      <label>
                        <span className="text-[10px] text-[#5a655f]">Mins</span>
                        <input
                          type="number"
                          min={30}
                          max={240}
                          value={tier.mins}
                          onChange={(e) => tier.setMins(Number(e.target.value))}
                          className="mt-0.5 w-full rounded-lg border border-[#d7d0c3] bg-white px-2 py-1.5"
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid gap-3 sm:grid-cols-4">
                <label className="text-xs">
                  <span className="font-semibold text-[#1c2420]">Matted Add ($)</span>
                  <input
                    type="number"
                    min={0}
                    max={300}
                    value={mattedFee}
                    onChange={(e) => setMattedFee(Number(e.target.value))}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-[#d7d0c3] px-3"
                  />
                </label>
                <label className="text-xs">
                  <span className="font-semibold text-[#1c2420]">Matted Buffer (min)</span>
                  <input
                    type="number"
                    min={0}
                    max={180}
                    value={mattedMins}
                    onChange={(e) => setMattedMins(Number(e.target.value))}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-[#d7d0c3] px-3"
                  />
                </label>
                <label className="text-xs">
                  <span className="font-semibold text-[#1c2420]">24h No-Show Fee ($)</span>
                  <input
                    type="number"
                    min={15}
                    max={300}
                    value={noShowFee}
                    onChange={(e) => setNoShowFee(Number(e.target.value))}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-[#d7d0c3] px-3"
                  />
                </label>
                <label className="text-xs">
                  <span className="font-semibold text-[#1c2420]">Max Dogs / Day</span>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={maxDogsPerDay}
                    onChange={(e) => setMaxDogsPerDay(Number(e.target.value))}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-[#d7d0c3] px-3"
                  />
                </label>
              </div>
            </section>

            {/* Section 3: Zip-to-Day Route Gatekeeper */}
            <section className="rounded-3xl border border-[#e6e0d5] bg-white p-5 sm:p-6 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#1b4332] flex items-center gap-1.5">
                    <MapPin className="h-4 w-4" aria-hidden="true" />
                    3. Weekly Zip-to-Day Route Map
                  </h2>
                  <p className="text-xs text-[#5a655f]">
                    Any zip code not listed here is automatically routed to the waitlist.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addZoneRow}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#1b4332] px-3 py-1.5 text-xs font-semibold text-[#1b4332] hover:bg-[#e8f2ec]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Zip
                </button>
              </div>

              <div className="space-y-2.5">
                {zones.map((zone) => (
                  <div
                    key={zone.id}
                    className="grid gap-2 rounded-2xl border border-[#e6e0d5] bg-[#faf8f4] p-3 sm:grid-cols-12 items-center"
                  >
                    <input
                      required
                      inputMode="numeric"
                      maxLength={5}
                      value={zone.zip}
                      onChange={(e) =>
                        updateZone(zone.id, {
                          zip: e.target.value.replace(/\D/g, "").slice(0, 5),
                        })
                      }
                      placeholder="Zip (33401)"
                      aria-label="Zip code"
                      className="sm:col-span-2 min-h-[40px] rounded-lg border border-[#d7d0c3] bg-white px-2.5 text-xs font-medium"
                    />
                    <input
                      required
                      value={zone.city}
                      onChange={(e) => updateZone(zone.id, { city: e.target.value })}
                      placeholder="Neighborhood / City"
                      aria-label="Neighborhood or city"
                      className="sm:col-span-4 min-h-[40px] rounded-lg border border-[#d7d0c3] bg-white px-2.5 text-xs"
                    />
                    <select
                      value={zone.serviceDay}
                      onChange={(e) => updateZone(zone.id, { serviceDay: e.target.value })}
                      aria-label="Service day"
                      className="sm:col-span-3 min-h-[40px] rounded-lg border border-[#d7d0c3] bg-white px-2.5 text-xs"
                    >
                      {WEEKDAYS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                    <input
                      value={zone.windowLabel}
                      onChange={(e) => updateZone(zone.id, { windowLabel: e.target.value })}
                      placeholder="9:30 AM - 2:30 PM"
                      aria-label="Arrival window"
                      className="sm:col-span-2 min-h-[40px] rounded-lg border border-[#d7d0c3] bg-white px-2.5 text-xs"
                    />
                    <div className="sm:col-span-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() => removeZone(zone.id)}
                        disabled={zones.length <= 1}
                        aria-label="Remove zip"
                        className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-[#5a655f] hover:bg-[#ebe5da] disabled:opacity-30"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <button
              type="submit"
              disabled={submitting}
              className="min-h-[52px] w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-[#1b4332] px-6 text-sm font-semibold text-white shadow-sm hover:bg-[#143326] disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Provisioning Van &amp; Routes...
                </>
              ) : (
                <>
                  <Calendar className="h-4 w-4" aria-hidden="true" />
                  Launch Live Booking Link &amp; Van Companion
                </>
              )}
            </button>
          </form>
        )}
      </main>
    </div>
  );
}

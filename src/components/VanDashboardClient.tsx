"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Loader2,
  MapPin,
  Navigation,
  Phone,
  PhoneMissed,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import type {
  VanBookingItem,
  VanDashboardPayload,
} from "@/lib/van-data";

interface VanDashboardClientProps {
  initialData: VanDashboardPayload;
  vanKey: string;
}

type ActiveTab = "schedule" | "calls" | "waitlist";

export function VanDashboardClient({ initialData, vanKey }: VanDashboardClientProps) {
  const [data, setData] = useState<VanDashboardPayload>(initialData);
  const [tab, setTab] = useState<ActiveTab>("schedule");
  const [scheduleFilter, setScheduleFilter] = useState<"upcoming" | "all">("upcoming");
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Modal state for 1-click No-Show charge confirmation & receipt preview
  const [confirmNoShowTarget, setConfirmNoShowTarget] = useState<VanBookingItem | null>(null);
  const [receiptModal, setReceiptModal] = useState<{
    title: string;
    message: string;
    paymentLinkUrl?: string;
  } | null>(null);

  const bookingPortalPath = `/book/${data.tenant.slug}`;

  const visibleBookings = useMemo(() => {
    if (scheduleFilter === "all") return data.bookings;
    return data.bookings.filter(
      (b) => b.status === "confirmed" && b.scheduledDate >= data.todayYmd
    );
  }, [data.bookings, data.todayYmd, scheduleFilter]);

  async function refreshDashboard() {
    setRefreshing(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/tenants/${encodeURIComponent(data.tenant.slug)}/van`,
        {
          headers: { "x-van-token": vanKey },
          cache: "no-store",
        }
      );
      const body = (await res.json()) as { ok: boolean; error?: string } & Partial<VanDashboardPayload>;
      if (!res.ok || !body.ok || !body.tenant) {
        throw new Error(body.error || "Could not refresh dashboard.");
      }
      setData({
        tenant: body.tenant,
        todayYmd: body.todayYmd ?? data.todayYmd,
        bookings: body.bookings ?? [],
        missedCalls: body.missedCalls ?? [],
        waitlist: body.waitlist ?? [],
        stats: body.stats ?? data.stats,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to refresh.");
    } finally {
      setRefreshing(false);
    }
  }

  async function handleCopyText(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      setErrorMsg("Clipboard unavailable in this browser.");
    }
  }

  async function handlePatch(
    action: "complete_booking" | "cancel_booking" | "notify_waitlist",
    id: string
  ) {
    setBusyId(id);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/tenants/${encodeURIComponent(data.tenant.slug)}/van`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "x-van-token": vanKey,
          },
          body: JSON.stringify({ action, id }),
        }
      );
      const body = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !body.ok) {
        throw new Error(body.error || "Could not update item.");
      }
      await refreshDashboard();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmNoShowCharge() {
    if (!confirmNoShowTarget) return;
    const target = confirmNoShowTarget;
    setBusyId(target.id);
    setErrorMsg(null);

    try {
      const res = await fetch(`/api/bookings/${encodeURIComponent(target.id)}/no-show`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-van-token": vanKey,
        },
        body: JSON.stringify({}),
      });
      const body = (await res.json()) as {
        ok: boolean;
        status?: string;
        receiptMessage?: string;
        paymentLinkUrl?: string;
        error?: string;
      };

      if (!res.ok || !body.ok) {
        throw new Error(body.error || "Could not process no-show charge.");
      }

      setConfirmNoShowTarget(null);
      setReceiptModal({
        title:
          body.status === "action_required"
            ? "Card Requires Verification — Payment Link Ready"
            : `$${target.policyFeeAmount || data.tenant.noShowFee} No-Show Fee Charged`,
        message: body.receiptMessage ?? "Policy notice generated.",
        paymentLinkUrl: body.paymentLinkUrl,
      });
      await refreshDashboard();
    } catch (err) {
      setConfirmNoShowTarget(null);
      setErrorMsg(err instanceof Error ? err.message : "No-show charge failed.");
    } finally {
      setBusyId(null);
    }
  }

  function buildBookingLink(phone?: string): string {
    const origin =
      typeof window !== "undefined" ? window.location.origin : "";
    const base = `${origin}${bookingPortalPath}`;
    return phone ? `${base}?phone=${encodeURIComponent(phone)}` : base;
  }

  function buildManualPolicyNotice(b: VanBookingItem): string {
    const fee = b.policyFeeAmount || data.tenant.noShowFee || 50;
    return `Automated Policy Notice from ${data.tenant.businessName}: Hi ${b.ownerName}, per our 24-hour cancellation & driveway no-show policy (Ref: ${b.policyRef}), a $${fee.toFixed(2)} fee applies for ${b.petName}'s reserved slot on ${b.scheduledDate}. Reply anytime if you'd like to rebook on our next route day.`;
  }

  return (
    <div className="min-h-screen bg-[#faf8f4] text-[#1c2420]">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-20 border-b border-[#e6e0d5] bg-[#faf8f4]/95 backdrop-blur">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1b4332] text-white">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate font-[family-name:var(--font-fraunces)] text-lg font-semibold text-[#1b4332]">
                  {data.tenant.businessName}
                </h1>
                <span className="rounded-full bg-[#e8f2ec] px-2 py-0.5 text-[10px] font-semibold text-[#1b4332]">
                  {data.tenant.a2pStatus === "approved" ? "Live SMS" : "Day-1 Mode"}
                </span>
              </div>
              <p className="truncate text-xs text-[#5a655f]">
                Van Companion · {data.tenant.area}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {data.tenant.gcalConnected ? (
              <span className="hidden sm:inline-flex items-center gap-1 rounded-xl border border-[#cfe1d6] bg-[#e8f2ec] px-2.5 py-2 text-[11px] font-semibold text-[#1b4332]">
                <Calendar className="h-3.5 w-3.5" />
                GCal Synced
              </span>
            ) : data.tenant.gcalConfigured ? (
              <a
                href={`/api/integrations/google/auth-url?slug=${encodeURIComponent(
                  data.tenant.slug
                )}&key=${encodeURIComponent(vanKey)}`}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-[#d7d0c3] bg-white px-3 text-xs font-semibold text-[#1b4332] hover:bg-[#e8f2ec]"
              >
                <Calendar className="h-3.5 w-3.5" />
                Connect Google Cal
              </a>
            ) : null}

            <button
              type="button"
              onClick={() => void handleCopyText("booking-link", buildBookingLink())}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-[#d7d0c3] bg-white px-3 text-xs font-semibold text-[#1c2420] hover:bg-[#f3efe7]"
            >
              {copiedId === "booking-link" ? (
                <Check className="h-3.5 w-3.5 text-[#1b4332]" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copiedId === "booking-link" ? "Link Copied" : "Copy Booking Link"}</span>
            </button>

            <button
              type="button"
              onClick={() => void refreshDashboard()}
              disabled={refreshing}
              aria-label="Refresh van schedule"
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-[#1b4332] bg-[#1b4332] px-3 text-xs font-semibold text-white hover:bg-[#143326] disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-5 space-y-5">
        {errorMsg && (
          <div
            role="alert"
            className="flex items-start justify-between gap-2 rounded-2xl border border-[#f2c6ac] bg-[#fdf2eb] px-4 py-3 text-xs font-medium text-[#9a4419]"
          >
            <span className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              aria-label="Dismiss error"
              className="rounded p-0.5 hover:bg-[#f7dfd1]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Value / ROI Proof Strip */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            {
              value: `$${data.stats.estimatedRevenue.toLocaleString()}`,
              label: "Booked revenue",
            },
            {
              value: String(data.stats.missedCallsCaught),
              label: "Missed calls caught",
            },
            {
              value: String(data.stats.outOfZoneBlocked),
              label: "Long drives blocked",
            },
            {
              value: `$${data.stats.noShowFeesProtected}`,
              label: "No-show fees recovered",
            },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-2xl border border-[#e6e0d5] bg-white p-3.5 shadow-xs"
            >
              <p className="font-[family-name:var(--font-fraunces)] text-2xl font-semibold text-[#1b4332]">
                {stat.value}
              </p>
              <p className="mt-0.5 text-xs text-[#5a655f]">{stat.label}</p>
            </div>
          ))}
        </section>

        {/* Tabs */}
        <nav
          aria-label="Van Companion Sections"
          className="grid grid-cols-3 gap-1.5 rounded-2xl border border-[#e6e0d5] bg-white p-1.5"
        >
          {(
            [
              {
                id: "schedule",
                label: `Route (${data.stats.upcomingCount})`,
              },
              {
                id: "calls",
                label: `Missed (${data.missedCalls.length})`,
              },
              {
                id: "waitlist",
                label: `Waitlist (${data.waitlist.length})`,
              },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[42px] rounded-xl px-2 text-xs font-semibold transition sm:text-sm ${
                tab === item.id
                  ? "bg-[#1b4332] text-white shadow-xs"
                  : "text-[#5a655f] hover:bg-[#f3efe7] hover:text-[#1c2420]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* TAB 1: ROUTE SCHEDULE */}
        {tab === "schedule" && (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-[#5a655f]">
                Today ({data.todayYmd}) &amp; upcoming van stops
              </p>
              <div className="flex gap-1 rounded-lg border border-[#e6e0d5] bg-white p-0.5">
                {(
                  [
                    { id: "upcoming", label: "Upcoming" },
                    { id: "all", label: "All" },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setScheduleFilter(f.id)}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                      scheduleFilter === f.id
                        ? "bg-[#e8f2ec] text-[#1b4332]"
                        : "text-[#5a655f]"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {visibleBookings.length === 0 ? (
              <div className="rounded-3xl border border-[#e6e0d5] bg-white p-8 text-center space-y-2">
                <Calendar className="mx-auto h-7 w-7 text-[#1b4332]" aria-hidden="true" />
                <p className="text-sm font-semibold text-[#1c2420]">
                  No {scheduleFilter === "upcoming" ? "upcoming " : ""}stops yet
                </p>
                <p className="text-xs text-[#5a655f]">
                  Share your booking link ({bookingPortalPath}) or miss a test call to see live
                  bookings land here.
                </p>
              </div>
            ) : (
              visibleBookings.map((b) => {
                const isToday = b.scheduledDate === data.todayYmd;
                const isMatted = b.coatCondition === "matted";
                const isTangled = b.coatCondition === "tangled";
                const mapsHref = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                  `${b.streetAddress}, ${b.zip}`
                )}`;

                return (
                  <article
                    key={b.id}
                    className="rounded-3xl border border-[#e6e0d5] bg-white p-4 sm:p-5 shadow-xs space-y-3.5"
                  >
                    {/* Header row */}
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-[family-name:var(--font-fraunces)] text-lg font-semibold text-[#1b4332]">
                            {b.petName}
                          </span>
                          <span className="text-xs font-medium text-[#5a655f]">
                            · {b.breed} ({b.dogSize})
                          </span>
                          {isToday && (
                            <span className="rounded-full bg-[#1b4332] px-2 py-0.5 text-[10px] font-semibold text-white">
                              TODAY
                            </span>
                          )}
                          {isMatted && (
                            <span className="rounded-full bg-[#fdf2eb] border border-[#f2c6ac] px-2 py-0.5 text-[10px] font-semibold text-[#a4491d]">
                              MATTED (+${b.mattingSurcharge})
                            </span>
                          )}
                          {isTangled && (
                            <span className="rounded-full bg-[#fef6e7] border border-[#f3d49c] px-2 py-0.5 text-[10px] font-semibold text-[#92400e]">
                              Light Tangles
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#5a655f] flex items-center gap-1.5">
                          <Clock className="h-3.5 w-3.5 text-[#1b4332]" aria-hidden="true" />
                          <span>
                            {b.scheduledDate} ({b.routeDay}) · {b.timeLabel} · {b.durationMinutes}m
                          </span>
                        </p>
                      </div>

                      <div className="text-right">
                        <p className="text-sm font-bold text-[#1b4332]">
                          ${b.estimateLow}–${b.estimateHigh}
                        </p>
                        <span
                          className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            b.status === "completed"
                              ? "bg-[#e8f2ec] text-[#1b4332]"
                              : b.status === "no_show_charged"
                                ? "bg-[#fdf2eb] text-[#a4491d]"
                                : b.status === "canceled"
                                  ? "bg-[#f3efe7] text-[#5a655f]"
                                  : "bg-[#f3efe7] text-[#1c2420]"
                          }`}
                        >
                          {b.status.replace(/_/g, " ")}
                        </span>
                      </div>
                    </div>

                    {/* Body: Photo + Address + Contact */}
                    <div className="flex items-start gap-3">
                      {b.coatPhotoUrl && (
                        <a
                          href={b.coatPhotoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="shrink-0 group relative"
                          title="Open full coat photo"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={b.coatPhotoUrl}
                            alt={`${b.petName} coat`}
                            className="h-16 w-16 rounded-xl object-cover border border-[#e6e0d5]"
                          />
                          <span className="mt-1 block text-center text-[10px] font-semibold text-[#1b4332] group-hover:underline">
                            Coat photo
                          </span>
                        </a>
                      )}

                      <div className="min-w-0 flex-1 space-y-1.5 text-xs">
                        <p className="font-semibold text-[#1c2420]">
                          {b.ownerName} ·{" "}
                          <span className="font-mono text-[11px] text-[#5a655f]">
                            {b.bookingRef}
                          </span>
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <a
                            href={mapsHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg bg-[#faf8f4] border border-[#e6e0d5] px-2.5 py-1.5 font-medium text-[#1c2420] hover:bg-[#e8f2ec]"
                          >
                            <Navigation className="h-3.5 w-3.5 text-[#1b4332]" aria-hidden="true" />
                            <span>
                              {b.streetAddress}, {b.zip}
                            </span>
                          </a>

                          <a
                            href={`tel:${b.ownerPhone}`}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#faf8f4] border border-[#e6e0d5] px-2.5 py-1.5 font-medium text-[#1c2420] hover:bg-[#e8f2ec]"
                          >
                            <Phone className="h-3.5 w-3.5 text-[#1b4332]" aria-hidden="true" />
                            <span>{b.ownerPhone}</span>
                          </a>
                        </div>

                        <p className="text-[11px] text-[#5a655f] flex flex-wrap items-center gap-2 pt-0.5">
                          <span className="inline-flex items-center gap-1">
                            <CreditCard className="h-3 w-3" aria-hidden="true" />
                            {b.hasCardOnFile
                              ? `Card •••• ${b.cardLast4 || "saved"} on file`
                              : "No card saved yet"}
                          </span>
                          <span>· Policy {b.policyRef}</span>
                        </p>
                      </div>
                    </div>

                    {/* Action buttons */}
                    {b.status === "confirmed" && (
                      <div className="flex flex-wrap gap-2 pt-1 border-t border-[#efe9df]">
                        <button
                          type="button"
                          disabled={busyId === b.id}
                          onClick={() => void handlePatch("complete_booking", b.id)}
                          className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1b4332] px-3 text-xs font-semibold text-white hover:bg-[#143326] disabled:opacity-60"
                        >
                          {busyId === b.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          Mark Done
                        </button>

                        {b.hasCardOnFile ? (
                          <button
                            type="button"
                            disabled={busyId === b.id}
                            onClick={() => setConfirmNoShowTarget(b)}
                            className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#c86d3b] bg-[#fdf2eb] px-3 text-xs font-semibold text-[#9a4419] hover:bg-[#c86d3b] hover:text-white disabled:opacity-60"
                          >
                            <ShieldAlert className="h-3.5 w-3.5" />
                            No-Show (${b.policyFeeAmount || data.tenant.noShowFee})
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopyText(
                                `notice-${b.id}`,
                                buildManualPolicyNotice(b)
                              )
                            }
                            className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#d7d0c3] bg-white px-3 text-xs font-semibold text-[#5a655f] hover:bg-[#f3efe7]"
                          >
                            {copiedId === `notice-${b.id}` ? (
                              <Check className="h-3.5 w-3.5 text-[#1b4332]" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                            {copiedId === `notice-${b.id}`
                              ? "Policy Notice Copied"
                              : "Copy No-Show Notice"}
                          </button>
                        )}
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </section>
        )}

        {/* TAB 2: MISSED CALLS CAUGHT */}
        {tab === "calls" && (
          <section className="space-y-3">
            {data.missedCalls.length === 0 ? (
              <div className="rounded-3xl border border-[#e6e0d5] bg-white p-8 text-center space-y-2">
                <PhoneMissed className="mx-auto h-7 w-7 text-[#c86d3b]" aria-hidden="true" />
                <p className="text-sm font-semibold text-[#1c2420]">No missed calls logged yet</p>
                <p className="text-xs text-[#5a655f]">
                  Calls missed inside the van trigger automatic text-backs and show up here.
                </p>
              </div>
            ) : (
              data.missedCalls.map((call) => {
                const quickReply = `Hey! Sorry I missed your call while grooming a pup inside the van. Check our route day in your neighborhood & grab a 30-sec quote here: ${buildBookingLink(
                  call.callerPhone
                )} (Reply STOP to opt out)`;

                return (
                  <article
                    key={call.id}
                    className="rounded-2xl border border-[#e6e0d5] bg-white p-4 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href={`tel:${call.callerPhone}`}
                          className="text-sm font-semibold text-[#1b4332] hover:underline"
                        >
                          {call.callerPhone}
                        </a>
                        {call.optOutBlocked ? (
                          <span className="rounded-full bg-[#fef6e7] px-2 py-0.5 text-[10px] font-semibold text-[#92400e]">
                            Opted Out (STOP)
                          </span>
                        ) : call.smsSent ? (
                          <span className="rounded-full bg-[#e8f2ec] px-2 py-0.5 text-[10px] font-semibold text-[#1b4332]">
                            Auto-SMS Sent
                          </span>
                        ) : (
                          <span className="rounded-full bg-[#f3efe7] px-2 py-0.5 text-[10px] font-semibold text-[#5a655f]">
                            Day-1 Callback Needed
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#5a655f]">
                        {new Date(call.createdAt).toLocaleString("en-US", {
                          month: "short",
                          day: "numeric",
                          hour: "numeric",
                          minute: "2-digit",
                        })}{" "}
                        · {call.dialStatus}
                      </p>
                    </div>

                    {!call.optOutBlocked && (
                      <button
                        type="button"
                        onClick={() => void handleCopyText(`call-${call.id}`, quickReply)}
                        className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-[#d7d0c3] bg-[#faf8f4] px-3 text-xs font-semibold text-[#1c2420] hover:bg-[#e8f2ec]"
                      >
                        {copiedId === `call-${call.id}` ? (
                          <Check className="h-3.5 w-3.5 text-[#1b4332]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedId === `call-${call.id}` ? "Copied Reply" : "Copy Quote Text"}
                      </button>
                    )}
                  </article>
                );
              })
            )}
          </section>
        )}

        {/* TAB 3: WAITLIST */}
        {tab === "waitlist" && (
          <section className="space-y-3">
            {data.waitlist.length === 0 ? (
              <div className="rounded-3xl border border-[#e6e0d5] bg-white p-8 text-center space-y-2">
                <MapPin className="mx-auto h-7 w-7 text-[#b45309]" aria-hidden="true" />
                <p className="text-sm font-semibold text-[#1c2420]">Waitlist is empty</p>
                <p className="text-xs text-[#5a655f]">
                  Out-of-radius leads are saved here automatically so you skip 45-minute drives.
                </p>
              </div>
            ) : (
              data.waitlist.map((lead) => {
                const slotOpenMsg = `Hi ${lead.ownerName}! This is ${data.tenant.businessName}. We have an opening near zip ${lead.zip} for ${lead.petName} (${lead.breed}) — grab it here: ${buildBookingLink(
                  lead.ownerPhone
                )} (Reply STOP to opt out)`;

                return (
                  <article
                    key={lead.id}
                    className="rounded-2xl border border-[#e6e0d5] bg-white p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-[#1c2420]">
                          {lead.petName} ({lead.breed}) ·{" "}
                          <span className="text-[#b45309]">Zip {lead.zip}</span>
                        </p>
                        <p className="text-xs text-[#5a655f]">
                          {lead.ownerName} · {lead.ownerPhone}
                          {lead.coatCondition ? ` · Coat: ${lead.coatCondition}` : ""}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          lead.status === "notified"
                            ? "bg-[#e8f2ec] text-[#1b4332]"
                            : "bg-[#fef6e7] text-[#92400e]"
                        }`}
                      >
                        {lead.status}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopyText(`wl-${lead.id}`, slotOpenMsg)}
                        className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-[#d7d0c3] bg-[#faf8f4] px-3 text-xs font-semibold text-[#1c2420] hover:bg-[#e8f2ec]"
                      >
                        {copiedId === `wl-${lead.id}` ? (
                          <Check className="h-3.5 w-3.5 text-[#1b4332]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedId === `wl-${lead.id}` ? "Copied Text" : "Copy Slot-Open Text"}
                      </button>

                      {lead.status === "waiting" && (
                        <button
                          type="button"
                          disabled={busyId === lead.id}
                          onClick={() => void handlePatch("notify_waitlist", lead.id)}
                          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[#1b4332] px-3 text-xs font-semibold text-white hover:bg-[#143326] disabled:opacity-60"
                        >
                          {busyId === lead.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          Mark Notified
                        </button>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </section>
        )}
      </main>

      {/* Single Confirmation Modal before charging a real $50 no-show fee */}
      {confirmNoShowTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="noshow-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <div className="w-full max-w-md rounded-3xl border border-[#e6e0d5] bg-white p-6 shadow-xl space-y-4">
            <h2
              id="noshow-modal-title"
              className="font-[family-name:var(--font-fraunces)] text-xl font-semibold text-[#1c2420]"
            >
              Charge ${confirmNoShowTarget.policyFeeAmount || data.tenant.noShowFee} No-Show Fee?
            </h2>
            <p className="text-xs leading-relaxed text-[#5a655f]">
              This will charge{" "}
              <strong className="text-[#1c2420]">
                {confirmNoShowTarget.ownerName}&apos;s card ending in{" "}
                {confirmNoShowTarget.cardLast4 || "••••"}
              </strong>{" "}
              per signed policy{" "}
              <span className="font-mono text-[#1b4332]">{confirmNoShowTarget.policyRef}</span> and
              generate a neutral automated receipt.
            </p>
            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setConfirmNoShowTarget(null)}
                className="min-h-[44px] flex-1 rounded-xl border border-[#d7d0c3] bg-white px-4 text-xs font-semibold text-[#1c2420] hover:bg-[#f3efe7]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === confirmNoShowTarget.id}
                onClick={() => void handleConfirmNoShowCharge()}
                className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#c86d3b] px-4 text-xs font-semibold text-white hover:bg-[#b25c2e] disabled:opacity-60"
              >
                {busyId === confirmNoShowTarget.id ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  "Confirm & Charge"
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Neutral Receipt Modal */}
      {receiptModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="receipt-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <div className="w-full max-w-md rounded-3xl border border-[#c7dfd0] bg-white p-6 shadow-xl space-y-4">
            <h2
              id="receipt-modal-title"
              className="font-[family-name:var(--font-fraunces)] text-xl font-semibold text-[#1b4332]"
            >
              {receiptModal.title}
            </h2>
            <p className="rounded-2xl border border-[#e6e0d5] bg-[#faf8f4] p-3.5 text-xs leading-relaxed text-[#1c2420]">
              {receiptModal.message}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleCopyText("receipt-copy", receiptModal.message)}
                className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#d7d0c3] bg-white px-4 text-xs font-semibold text-[#1c2420] hover:bg-[#f3efe7]"
              >
                {copiedId === "receipt-copy" ? (
                  <Check className="h-3.5 w-3.5 text-[#1b4332]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedId === "receipt-copy" ? "Copied Receipt" : "Copy Receipt"}
              </button>
              {receiptModal.paymentLinkUrl && (
                <a
                  href={receiptModal.paymentLinkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] inline-flex items-center justify-center gap-1 rounded-xl border border-[#1b4332] px-4 text-xs font-semibold text-[#1b4332] hover:bg-[#e8f2ec]"
                >
                  Pay Link
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
              <button
                type="button"
                onClick={() => setReceiptModal(null)}
                className="min-h-[44px] flex-1 rounded-xl bg-[#1b4332] px-4 text-xs font-semibold text-white hover:bg-[#143326]"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

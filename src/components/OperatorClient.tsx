"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Wrench,
} from "lucide-react";

interface VanSummary {
  id: string;
  slug: string;
  businessName: string;
  ownerName: string;
  ownerEmail: string;
  ownerPhone: string;
  area: string;
  timezone: string;
  twilioNumber: string | null;
  a2pStatus: string;
  planTier: string;
  gcalConnected: boolean;
  bookingUrl: string;
  vanUrl: string;
  icsUrl: string;
  metrics: {
    bookingsCount: number;
    bookedRevenue: number;
    missedCallsCount: number;
    waitlistBlockedCount: number;
    noShowProtected: number;
  };
}

interface OutreachLeadRow {
  id: string;
  business_name: string;
  owner_name: string | null;
  location: string | null;
  channel: string | null;
  ig_handle: string | null;
  email: string | null;
  phone: string | null;
  booking_signal: string | null;
  cold_dm: string | null;
  follow_up_day3: string | null;
  follow_up_day7: string | null;
  status: string;
  reply_notes: string | null;
  demo_preset: string | null;
}

interface IntegrationsStatus {
  supabase: boolean;
  stripe: boolean;
  twilio: boolean;
  gcal: boolean;
  smtp: boolean;
  n8n: boolean;
}

interface OperatorClientProps {
  initialAuthorized: boolean;
  passcodeConfigured: boolean;
}

const LEAD_STATUSES = [
  "To Contact",
  "Ready to Send",
  "DM Sent",
  "Follow-Up 1",
  "Replied",
  "Pilot Booked",
  "Skipped",
] as const;

export function OperatorClient({
  initialAuthorized,
  passcodeConfigured,
}: OperatorClientProps) {
  const [authorized, setAuthorized] = useState(initialAuthorized);
  const [passcode, setPasscode] = useState("");
  const [authLoading, setAuthLoading] = useState(false);

  const [tab, setTab] = useState<"vans" | "outreach" | "health">("vans");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [vans, setVans] = useState<VanSummary[]>([]);
  const [leads, setLeads] = useState<OutreachLeadRow[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationsStatus | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("All");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  // Local edits for vans and leads
  const [twilioDrafts, setTwilioDrafts] = useState<Record<string, string>>({});
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [reminderTestResult, setReminderTestResult] = useState<string | null>(null);

  const applyOverviewData = useCallback(
    (data: {
      vans?: VanSummary[];
      leads?: OutreachLeadRow[];
      integrations?: IntegrationsStatus;
    }) => {
      setVans(data.vans ?? []);
      setLeads(data.leads ?? []);
      setIntegrations(data.integrations ?? null);
      setTwilioDrafts(
        Object.fromEntries((data.vans ?? []).map((v) => [v.id, v.twilioNumber ?? ""]))
      );
      setNoteDrafts(
        Object.fromEntries((data.leads ?? []).map((l) => [l.id, l.reply_notes ?? ""]))
      );
    },
    []
  );

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/operator/overview", { cache: "no-store" });
      if (res.status === 401) {
        setAuthorized(false);
        return;
      }
      const data = (await res.json()) as {
        ok: boolean;
        vans?: VanSummary[];
        leads?: OutreachLeadRow[];
        integrations?: IntegrationsStatus;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Could not load operator overview.");
      }
      applyOverviewData(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load console.");
    } finally {
      setLoading(false);
    }
  }, [applyOverviewData]);

  useEffect(() => {
    if (!authorized) return;
    let active = true;
    async function hydrate() {
      try {
        const res = await fetch("/api/operator/overview", { cache: "no-store" });
        if (!active) return;
        if (res.status === 401) {
          setAuthorized(false);
          return;
        }
        const data = (await res.json()) as {
          ok: boolean;
          vans?: VanSummary[];
          leads?: OutreachLeadRow[];
          integrations?: IntegrationsStatus;
          error?: string;
        };
        if (!active) return;
        if (!res.ok || !data.ok) {
          throw new Error(data.error || "Could not load operator overview.");
        }
        applyOverviewData(data);
      } catch (err) {
        if (active) {
          setErrorMsg(err instanceof Error ? err.message : "Failed to load console.");
        }
      }
    }
    void hydrate();
    return () => {
      active = false;
    };
  }, [authorized, applyOverviewData]);

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setAuthLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/operator/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode }),
      });
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Invalid passcode.");
      }
      setAuthorized(true);
      setPasscode("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Login failed.");
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleSignOut() {
    await fetch("/api/operator/session", { method: "DELETE" });
    setAuthorized(false);
  }

  async function copyText(id: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      setErrorMsg("Clipboard unavailable.");
    }
  }

  async function handleUpdateTenant(
    id: string,
    patch: { a2pStatus?: string; twilioNumber?: string; planTier?: string }
  ) {
    setBusyId(id);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/operator/tenants/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Could not update van.");
      }
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Update failed.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleSeedLeads() {
    setSeeding(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/operator/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "seed_13" }),
      });
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Could not import leads.");
      }
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Import failed.");
    } finally {
      setSeeding(false);
    }
  }

  async function handleUpdateLead(
    id: string,
    patch: { status?: string; replyNotes?: string }
  ) {
    setBusyId(id);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/operator/leads", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, ...patch }),
      });
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Could not update lead.");
      }
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to save lead.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDryRunReminders() {
    setReminderTestResult(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/operator/test-reminders", { cache: "no-store" });
      const data = (await res.json()) as {
        ok: boolean;
        dueCount?: number;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Reminder check failed.");
      }
      setReminderTestResult(
        `Cron query succeeded — ${data.dueCount ?? 0} appointment(s) due for 24h reminders right now.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Test failed.");
    }
  }

  const filteredLeads = useMemo(() => {
    if (statusFilter === "All") return leads;
    return leads.filter((l) => l.status === statusFilter);
  }, [leads, statusFilter]);

  const totals = useMemo(() => {
    return vans.reduce(
      (acc, v) => ({
        vans: acc.vans + 1,
        revenue: acc.revenue + v.metrics.bookedRevenue,
        calls: acc.calls + v.metrics.missedCallsCount,
        noShows: acc.noShows + v.metrics.noShowProtected,
      }),
      { vans: 0, revenue: 0, calls: 0, noShows: 0 }
    );
  }, [vans]);

  if (!authorized) {
    return (
      <main className="min-h-screen bg-[#faf8f4] flex items-center justify-center px-4 py-12">
        <form
          onSubmit={handleSignIn}
          className="w-full max-w-md rounded-3xl border border-[#e6e0d5] bg-white p-8 shadow-xs space-y-5"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1b4332] text-white">
              <Lock className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="font-[family-name:var(--font-fraunces)] text-xl font-semibold text-[#1b4332]">
                PawRoute Operator Console
              </h1>
              <p className="text-xs text-[#5a655f]">Agency Pilot &amp; Cold Outreach CRM</p>
            </div>
          </div>

          {!passcodeConfigured && (
            <div className="rounded-xl border border-[#f3d49c] bg-[#fef6e7] p-3 text-xs text-[#92400e]">
              Set a custom <code>OPERATOR_PASSCODE</code> inside <code>.env.local</code> to unlock
              this console.
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-[#f2c6ac] bg-[#fdf2eb] p-3 text-xs font-medium text-[#9a4419]">
              {errorMsg}
            </div>
          )}

          <div>
            <label htmlFor="op-pass" className="block text-xs font-semibold text-[#1c2420]">
              Operator Passcode
            </label>
            <input
              id="op-pass"
              type="password"
              required
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="Enter OPERATOR_PASSCODE"
              className="mt-1 min-h-[46px] w-full rounded-xl border border-[#d7d0c3] px-3.5 text-sm focus:border-[#1b4332] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={authLoading || !passcodeConfigured}
            className="min-h-[46px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#1b4332] text-sm font-semibold text-white hover:bg-[#143326] disabled:opacity-50"
          >
            {authLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Unlock Console"}
          </button>
        </form>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-[#faf8f4] text-[#1c2420]">
      <header className="sticky top-0 z-20 border-b border-[#e6e0d5] bg-[#faf8f4]/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1b4332] text-white">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h1 className="font-[family-name:var(--font-fraunces)] text-lg font-semibold text-[#1b4332]">
                PawRoute Operator
              </h1>
              <p className="text-xs text-[#5a655f]">
                Pilot Proof · Cold DM Tracker · System Health
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/onboarding"
              className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-[#1b4332] bg-[#1b4332] px-3 text-xs font-semibold text-white hover:bg-[#143326]"
            >
              <Plus className="h-3.5 w-3.5" />
              Onboard Van
            </Link>
            <button
              type="button"
              onClick={() => void loadOverview()}
              disabled={loading}
              aria-label="Refresh operator data"
              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl border border-[#d7d0c3] bg-white px-2.5 text-xs font-semibold text-[#1c2420] hover:bg-[#f3efe7]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-[#d7d0c3] bg-white px-3 text-xs font-semibold text-[#5a655f] hover:bg-[#f3efe7]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Lock
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 space-y-6">
        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-2xl border border-[#f2c6ac] bg-[#fdf2eb] px-4 py-3 text-xs font-medium text-[#9a4419]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Agency KPI Strip */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { value: String(totals.vans), label: "Active Client Vans" },
            { value: `$${totals.revenue.toLocaleString()}`, label: "Booked Revenue Proof" },
            { value: String(totals.calls), label: "Missed Calls Caught" },
            { value: `$${totals.noShows}`, label: "No-Show Fees Recovered" },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-2xl border border-[#e6e0d5] bg-white p-4 shadow-xs"
            >
              <p className="font-[family-name:var(--font-fraunces)] text-2xl font-semibold text-[#1b4332]">
                {item.value}
              </p>
              <p className="mt-0.5 text-xs text-[#5a655f]">{item.label}</p>
            </div>
          ))}
        </section>

        {/* Tabs */}
        <nav className="inline-flex rounded-2xl border border-[#e6e0d5] bg-white p-1.5 gap-1">
          {[
            { id: "vans" as const, label: `Active Vans (${vans.length})` },
            { id: "outreach" as const, label: `Cold Outreach (${leads.length})` },
            { id: "health" as const, label: "System Readiness" },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`min-h-[38px] rounded-xl px-4 text-xs font-semibold transition ${
                tab === t.id
                  ? "bg-[#1b4332] text-white"
                  : "text-[#5a655f] hover:bg-[#f3efe7] hover:text-[#1c2420]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>

        {/* TAB 1: VANS */}
        {tab === "vans" && (
          <section className="space-y-4">
            {vans.map((van) => (
              <article
                key={van.id}
                className="rounded-3xl border border-[#e6e0d5] bg-white p-5 shadow-xs space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-[family-name:var(--font-fraunces)] text-lg font-semibold text-[#1b4332]">
                        {van.businessName}
                      </h2>
                      <span className="rounded-full bg-[#e8f2ec] px-2.5 py-0.5 text-[10px] font-semibold text-[#1b4332]">
                        {van.planTier === "pilot_297" ? "Pilot $297/$97" : "Standard $597+/$149"}
                      </span>
                      {van.gcalConnected && (
                        <span className="rounded-full bg-[#f3efe7] px-2 py-0.5 text-[10px] font-semibold text-[#1c2420]">
                          GCal Synced
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#5a655f]">
                      {van.ownerName} · {van.area} · {van.ownerEmail} · {van.ownerPhone}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2 text-xs">
                    <Link
                      href={`/book/${van.slug}`}
                      target="_blank"
                      className="inline-flex items-center gap-1 rounded-xl border border-[#d7d0c3] px-3 py-1.5 font-semibold hover:bg-[#f3efe7]"
                    >
                      Booking Link
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                    <Link
                      href={van.vanUrl.replace(/^https?:\/\/[^/]+/, "")}
                      target="_blank"
                      className="inline-flex items-center gap-1 rounded-xl bg-[#1b4332] px-3 py-1.5 font-semibold text-white hover:bg-[#143326]"
                    >
                      Van View
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  </div>
                </div>

                {/* Proof metrics */}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 text-xs">
                  <div className="rounded-xl bg-[#faf8f4] border border-[#e6e0d5] p-2.5">
                    <span className="text-[#5a655f]">Bookings:</span>{" "}
                    <strong>{van.metrics.bookingsCount}</strong>
                  </div>
                  <div className="rounded-xl bg-[#faf8f4] border border-[#e6e0d5] p-2.5">
                    <span className="text-[#5a655f]">Est. Booked:</span>{" "}
                    <strong>${van.metrics.bookedRevenue}</strong>
                  </div>
                  <div className="rounded-xl bg-[#faf8f4] border border-[#e6e0d5] p-2.5">
                    <span className="text-[#5a655f]">Calls Caught:</span>{" "}
                    <strong>{van.metrics.missedCallsCount}</strong>
                  </div>
                  <div className="rounded-xl bg-[#faf8f4] border border-[#e6e0d5] p-2.5">
                    <span className="text-[#5a655f]">Drives Saved:</span>{" "}
                    <strong>{van.metrics.waitlistBlockedCount}</strong>
                  </div>
                  <div className="rounded-xl bg-[#faf8f4] border border-[#e6e0d5] p-2.5">
                    <span className="text-[#5a655f]">No-Shows:</span>{" "}
                    <strong>${van.metrics.noShowProtected}</strong>
                  </div>
                </div>

                {/* A2P 10DLC & Twilio Controls */}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#efe9df] text-xs">
                  <label className="flex items-center gap-1.5">
                    <span className="font-semibold text-[#5a655f]">A2P:</span>
                    <select
                      value={van.a2pStatus}
                      disabled={busyId === van.id}
                      onChange={(e) =>
                        void handleUpdateTenant(van.id, { a2pStatus: e.target.value })
                      }
                      className="rounded-lg border border-[#d7d0c3] bg-white px-2.5 py-1.5 font-medium"
                    >
                      <option value="day1_email_fallback">Day-1 Email Fallback</option>
                      <option value="pending_a2p">A2P Pending Review</option>
                      <option value="approved">A2P Approved (Live SMS)</option>
                    </select>
                  </label>

                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-[#5a655f]">Twilio #:</span>
                    <input
                      value={twilioDrafts[van.id] ?? ""}
                      onChange={(e) =>
                        setTwilioDrafts((prev) => ({ ...prev, [van.id]: e.target.value }))
                      }
                      placeholder="+15615550100"
                      className="w-36 rounded-lg border border-[#d7d0c3] px-2.5 py-1.5 font-mono text-xs"
                    />
                    <button
                      type="button"
                      disabled={busyId === van.id}
                      onClick={() =>
                        void handleUpdateTenant(van.id, {
                          twilioNumber: twilioDrafts[van.id] ?? "",
                        })
                      }
                      className="rounded-lg border border-[#d7d0c3] bg-[#faf8f4] px-2.5 py-1.5 font-semibold hover:bg-[#e8f2ec]"
                    >
                      Save #
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </section>
        )}

        {/* TAB 2: COLD OUTREACH TRACKER */}
        {tab === "outreach" && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {["All", ...LEAD_STATUSES].map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      statusFilter === st
                        ? "bg-[#1b4332] text-white"
                        : "border border-[#e6e0d5] bg-white text-[#5a655f]"
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={seeding}
                onClick={() => void handleSeedLeads()}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[#c86d3b] px-3.5 text-xs font-semibold text-white hover:bg-[#b25c2e] disabled:opacity-60"
              >
                {seeding ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                Import 13 US Leads
              </button>
            </div>

            {filteredLeads.length === 0 ? (
              <div className="rounded-3xl border border-[#e6e0d5] bg-white p-8 text-center space-y-2">
                <Send className="mx-auto h-7 w-7 text-[#c86d3b]" />
                <p className="text-sm font-semibold">No outreach leads in this filter</p>
                <p className="text-xs text-[#5a655f]">
                  Click <strong>Import 13 US Leads</strong> to load your vetted solo US groomers.
                </p>
              </div>
            ) : (
              filteredLeads.map((lead) => {
                const demoUrl =
                  typeof window !== "undefined" && lead.demo_preset
                    ? `${window.location.origin}/?preset=${encodeURIComponent(lead.demo_preset)}`
                    : lead.demo_preset
                      ? `/?preset=${lead.demo_preset}`
                      : "";

                return (
                  <article
                    key={lead.id}
                    className="rounded-3xl border border-[#e6e0d5] bg-white p-5 shadow-xs space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="font-[family-name:var(--font-fraunces)] text-base font-semibold text-[#1b4332]">
                          {lead.business_name}
                        </h3>
                        <p className="text-xs text-[#5a655f]">
                          {lead.owner_name || "Owner"} · {lead.location} · {lead.channel}
                          {lead.ig_handle ? ` (${lead.ig_handle})` : ""}
                          {lead.email ? ` · ${lead.email}` : ""}
                        </p>
                        {lead.booking_signal && (
                          <p className="mt-1 text-[11px] text-[#9a4419]">
                            Signal: {lead.booking_signal}
                          </p>
                        )}
                      </div>

                      <select
                        value={lead.status}
                        disabled={busyId === lead.id}
                        onChange={(e) =>
                          void handleUpdateLead(lead.id, { status: e.target.value })
                        }
                        className="rounded-xl border border-[#d7d0c3] bg-[#faf8f4] px-3 py-1.5 text-xs font-semibold text-[#1c2420]"
                      >
                        {LEAD_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>

                    {lead.cold_dm && (
                      <p className="rounded-2xl border border-[#e6e0d5] bg-[#faf8f4] p-3 text-xs leading-relaxed text-[#1c2420]">
                        {lead.cold_dm}
                      </p>
                    )}

                    <div className="flex flex-wrap gap-2">
                      {lead.cold_dm && (
                        <button
                          type="button"
                          onClick={() => void copyText(`dm1-${lead.id}`, lead.cold_dm!)}
                          className="inline-flex items-center gap-1 rounded-xl border border-[#d7d0c3] bg-white px-2.5 py-1.5 text-xs font-semibold hover:bg-[#e8f2ec]"
                        >
                          {copiedId === `dm1-${lead.id}` ? (
                            <Check className="h-3.5 w-3.5 text-[#1b4332]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          Copy DM #1
                        </button>
                      )}
                      {lead.follow_up_day3 && (
                        <button
                          type="button"
                          onClick={() => void copyText(`d3-${lead.id}`, lead.follow_up_day3!)}
                          className="inline-flex items-center gap-1 rounded-xl border border-[#d7d0c3] bg-white px-2.5 py-1.5 text-xs font-semibold hover:bg-[#e8f2ec]"
                        >
                          {copiedId === `d3-${lead.id}` ? (
                            <Check className="h-3.5 w-3.5 text-[#1b4332]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          Day 3
                        </button>
                      )}
                      {lead.follow_up_day7 && (
                        <button
                          type="button"
                          onClick={() => void copyText(`d7-${lead.id}`, lead.follow_up_day7!)}
                          className="inline-flex items-center gap-1 rounded-xl border border-[#d7d0c3] bg-white px-2.5 py-1.5 text-xs font-semibold hover:bg-[#e8f2ec]"
                        >
                          {copiedId === `d7-${lead.id}` ? (
                            <Check className="h-3.5 w-3.5 text-[#1b4332]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          Day 7
                        </button>
                      )}
                      {demoUrl && (
                        <button
                          type="button"
                          onClick={() => void copyText(`url-${lead.id}`, demoUrl)}
                          className="inline-flex items-center gap-1 rounded-xl bg-[#1b4332] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#143326]"
                        >
                          {copiedId === `url-${lead.id}` ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          Copy Demo Link
                        </button>
                      )}
                    </div>

                    <div className="flex gap-2">
                      <input
                        value={noteDrafts[lead.id] ?? ""}
                        onChange={(e) =>
                          setNoteDrafts((prev) => ({ ...prev, [lead.id]: e.target.value }))
                        }
                        placeholder="Reply notes / next step..."
                        className="flex-1 rounded-xl border border-[#d7d0c3] px-3 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        disabled={busyId === lead.id}
                        onClick={() =>
                          void handleUpdateLead(lead.id, {
                            replyNotes: noteDrafts[lead.id] ?? "",
                          })
                        }
                        className="rounded-xl border border-[#d7d0c3] bg-[#faf8f4] px-3 py-1.5 text-xs font-semibold hover:bg-[#e8f2ec]"
                      >
                        Save Note
                      </button>
                    </div>
                  </article>
                );
              })
            )}
          </section>
        )}

        {/* TAB 3: INTEGRATION HEALTH */}
        {tab === "health" && integrations && (
          <section className="rounded-3xl border border-[#e6e0d5] bg-white p-6 shadow-xs space-y-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-[#1b4332] flex items-center gap-2">
                  <Wrench className="h-4 w-4" />
                  Environment &amp; Integration Status
                </h2>
                <p className="text-xs text-[#5a655f]">
                  Configure optional API keys in <code>.env.local</code> or Vercel Project Settings
                  as you activate live billing and SMS.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleDryRunReminders()}
                className="min-h-[38px] rounded-xl border border-[#1b4332] px-3 text-xs font-semibold text-[#1b4332] hover:bg-[#e8f2ec]"
              >
                Dry-Run 24h Reminders
              </button>
            </div>

            {reminderTestResult && (
              <div className="rounded-xl border border-[#cfe1d6] bg-[#e8f2ec] px-3.5 py-2.5 text-xs font-medium text-[#1b4332]">
                {reminderTestResult}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[
                {
                  name: "Supabase DB & Storage",
                  ready: integrations.supabase,
                  note: "Required — stores vans, routes, bookings, coat photos",
                },
                {
                  name: "Stripe SetupIntent",
                  ready: integrations.stripe,
                  note: "Add STRIPE_SECRET_KEY + NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
                },
                {
                  name: "Twilio Voice & SMS",
                  ready: integrations.twilio,
                  note: "Add TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN when onboarding Pilot #1",
                },
                {
                  name: "Google Calendar OAuth",
                  ready: integrations.gcal,
                  note: "Add GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET ($0 GCP free tier)",
                },
                {
                  name: "SMTP Day-1 Email Alerts",
                  ready: integrations.smtp,
                  note: "Add SMTP_HOST / USER / PASS (Gmail App Password or Resend)",
                },
                {
                  name: "n8n Production Workflows",
                  ready: integrations.n8n,
                  note: "Optional — set N8N_WEBHOOK_BASE_URL to local/hosted n8n",
                },
              ].map((item) => (
                <div
                  key={item.name}
                  className="rounded-2xl border border-[#e6e0d5] bg-[#faf8f4] p-4 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#1c2420]">{item.name}</span>
                    {item.ready ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#e8f2ec] px-2 py-0.5 text-[10px] font-semibold text-[#1b4332]">
                        <CheckCircle2 className="h-3 w-3" />
                        Ready
                      </span>
                    ) : (
                      <span className="rounded-full bg-[#fef6e7] px-2 py-0.5 text-[10px] font-semibold text-[#92400e]">
                        Pending Keys
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#5a655f]">{item.note}</p>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

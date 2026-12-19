"use client";

import { useState } from "react";
import { CheckCircle2, Copy, Check, ExternalLink, Loader2, ShieldAlert } from "lucide-react";

interface NoShowActionClientProps {
  bookingId: string;
  exp: string;
  sig: string;
  businessName: string;
  ownerName: string;
  petName: string;
  scheduledDate: string;
  policyRef: string;
  feeAmount: number;
  cardLast4: string | null;
  hasCardOnFile: boolean;
  alreadyCharged: boolean;
}

export function NoShowActionClient(props: NoShowActionClientProps) {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{
    message: string;
    paymentLinkUrl?: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  async function handleConfirmCharge() {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/bookings/${encodeURIComponent(props.bookingId)}/no-show?exp=${encodeURIComponent(
          props.exp
        )}&sig=${encodeURIComponent(props.sig)}`,
        { method: "POST" }
      );
      const data = (await res.json()) as {
        ok: boolean;
        receiptMessage?: string;
        paymentLinkUrl?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Could not process no-show charge.");
      }
      setReceipt({
        message: data.receiptMessage || "No-show fee processed.",
        paymentLinkUrl: data.paymentLinkUrl,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Charge failed.");
    } finally {
      setLoading(false);
    }
  }

  async function handleCopy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked
    }
  }

  return (
    <div className="w-full max-w-md rounded-3xl border border-[#e6e0d5] bg-white p-6 sm:p-8 shadow-xs space-y-5">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#fdf2eb] text-[#c86d3b]">
          <ShieldAlert className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#c86d3b]">
            {props.businessName}
          </p>
          <h1 className="font-[family-name:var(--font-fraunces)] text-xl font-semibold text-[#1b4332]">
            1-Tap No-Show Policy Enforcer
          </h1>
        </div>
      </div>

      <div className="rounded-2xl border border-[#e6e0d5] bg-[#faf8f4] p-4 space-y-1.5 text-xs">
        <p className="font-semibold text-[#1c2420] text-sm">
          {props.petName} · {props.ownerName}
        </p>
        <p className="text-[#5a655f]">
          Scheduled: {props.scheduledDate} · Policy Ref:{" "}
          <span className="font-mono text-[#1b4332]">{props.policyRef}</span>
        </p>
        <p className="text-[#5a655f]">
          Card on File:{" "}
          {props.hasCardOnFile ? `•••• ${props.cardLast4 || "saved"}` : "No card tokenized"}
        </p>
      </div>

      {errorMsg && (
        <p
          role="alert"
          className="rounded-xl border border-[#f2c6ac] bg-[#fdf2eb] p-3 text-xs font-medium text-[#9a4419]"
        >
          {errorMsg}
        </p>
      )}

      {props.alreadyCharged || receipt ? (
        <div className="rounded-2xl border border-[#c7dfd0] bg-[#e8f2ec] p-4 space-y-3">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-[#1b4332]">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            {receipt ? "Fee Processed & Receipt Ready" : "Already Charged"}
          </p>
          {receipt && (
            <>
              <p className="rounded-xl bg-white p-3 text-xs leading-relaxed text-[#1c2420] border border-[#cde1d5]">
                {receipt.message}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopy(receipt.message)}
                  className="min-h-[40px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#1b4332] bg-white px-3 text-xs font-semibold text-[#1b4332]"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? "Copied" : "Copy Receipt"}
                </button>
                {receipt.paymentLinkUrl && (
                  <a
                    href={receipt.paymentLinkUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[40px] inline-flex items-center justify-center gap-1 rounded-xl bg-[#1b4332] px-3 text-xs font-semibold text-white"
                  >
                    Pay Link
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            </>
          )}
        </div>
      ) : (
        <button
          type="button"
          disabled={loading || !props.hasCardOnFile}
          onClick={() => void handleConfirmCharge()}
          className="min-h-[48px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#c86d3b] px-4 text-sm font-semibold text-white hover:bg-[#b25c2e] disabled:opacity-50"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Charging ${props.feeAmount}...
            </>
          ) : props.hasCardOnFile ? (
            `Confirm & Charge $${props.feeAmount} No-Show Fee`
          ) : (
            "No Saved Card on File"
          )}
        </button>
      )}
    </div>
  );
}

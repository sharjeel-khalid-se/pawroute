import crypto from "node:crypto";
import nodemailer from "nodemailer";
import { timingSafeStringEqual } from "@/lib/auth";

export function isTwilioConfigured(): boolean {
  return Boolean(
    process.env.TWILIO_ACCOUNT_SID?.trim() && process.env.TWILIO_AUTH_TOKEN?.trim()
  );
}

export function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim()
  );
}

export function xmlEscape(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function twimlResponse(xmlBody: string): Response {
  const xml = `<?xml version="1.0" encoding="UTF-8"?><Response>${xmlBody}</Response>`;
  return new Response(xml, {
    status: 200,
    headers: { "Content-Type": "text/xml; charset=utf-8" },
  });
}

export function getAppBaseUrl(req: Request): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) return configured.replace(/\/$/, "");
  const proto = req.headers.get("x-forwarded-proto") || "http";
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || "localhost:3000";
  return `${proto}://${host}`.replace(/\/$/, "");
}

export function getPublicRequestUrl(req: Request): string {
  const url = new URL(req.url);
  const proto = req.headers.get("x-forwarded-proto");
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  if (proto && host) {
    return `${proto}://${host}${url.pathname}${url.search}`;
  }
  return req.url;
}

export function computeTwilioSignature(
  authToken: string,
  url: string,
  params: Record<string, string>
): string {
  const sortedKeys = Object.keys(params).sort();
  let data = url;
  for (const key of sortedKeys) {
    data += key + params[key];
  }
  return crypto.createHmac("sha1", authToken).update(data, "utf8").digest("base64");
}

export function verifyTwilioWebhookRequest(
  req: Request,
  params: Record<string, string>
): { ok: true; skipped: boolean } | { ok: false; status: number; error: string } {
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();

  if (!authToken) {
    if (process.env.NODE_ENV === "production") {
      return {
        ok: false,
        status: 503,
        error: "TWILIO_AUTH_TOKEN is required in production to verify webhook signatures.",
      };
    }
    // Allow unsigned local tests while building for $0 before buying a Twilio number
    return { ok: true, skipped: true };
  }

  const signature = req.headers.get("x-twilio-signature")?.trim();
  if (!signature) {
    return { ok: false, status: 403, error: "Missing X-Twilio-Signature header." };
  }

  const candidates = Array.from(new Set([getPublicRequestUrl(req), req.url]));
  const matched = candidates.some((candidateUrl) =>
    timingSafeStringEqual(computeTwilioSignature(authToken, candidateUrl, params), signature)
  );

  if (!matched) {
    return { ok: false, status: 403, error: "Invalid X-Twilio-Signature header." };
  }

  return { ok: true, skipped: false };
}

export function buildMissedCallSms(businessName: string, bookingUrl: string): string {
  return `Hey! This is ${businessName}. I'm hands-on grooming a pup right now and can't grab the phone. Check our day in your neighborhood, get an instant quote & lock a spot in 30 sec: ${bookingUrl} (Reply STOP to opt out)`;
}

export async function sendTwilioSms(params: {
  to: string;
  from: string;
  body: string;
}): Promise<{ sent: boolean; sid: string | null; channel: "twilio" | "simulated"; error?: string }> {
  const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const token = process.env.TWILIO_AUTH_TOKEN?.trim();

  if (!sid || !token || !params.from) {
    return {
      sent: false,
      sid: null,
      channel: "simulated",
      error: "Twilio credentials or sender number not configured.",
    };
  }

  try {
    const authHeader = Buffer.from(`${sid}:${token}`).toString("base64");
    const form = new URLSearchParams({
      To: params.to,
      From: params.from,
      Body: params.body,
    });

    const res = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${authHeader}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: form.toString(),
      }
    );

    const data = (await res.json()) as { sid?: string; message?: string };
    if (!res.ok) {
      return {
        sent: false,
        sid: null,
        channel: "twilio",
        error: data.message || `Twilio returned HTTP ${res.status}`,
      };
    }

    return { sent: true, sid: data.sid ?? null, channel: "twilio" };
  } catch (err) {
    return {
      sent: false,
      sid: null,
      channel: "twilio",
      error: err instanceof Error ? err.message : "Twilio request failed.",
    };
  }
}

export async function sendDay1Email(params: {
  to: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<{ sent: boolean; messageId: string | null; error?: string }> {
  if (!isSmtpConfigured()) {
    console.info("[PawRoute Day-1 Email Draft - SMTP not configured]", {
      to: params.to,
      subject: params.subject,
    });
    return { sent: false, messageId: null, error: "SMTP not configured." };
  }

  try {
    const port = Number(process.env.SMTP_PORT) || 587;
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST?.trim(),
      port,
      secure: port === 465,
      auth: {
        user: process.env.SMTP_USER?.trim(),
        pass: process.env.SMTP_PASS?.trim(),
      },
    });

    const info = await transporter.sendMail({
      from: process.env.SMTP_FROM?.trim() || process.env.SMTP_USER?.trim(),
      to: params.to,
      subject: params.subject,
      text: params.text,
      html: params.html,
    });

    return { sent: true, messageId: info.messageId ?? null };
  } catch (err) {
    return {
      sent: false,
      messageId: null,
      error: err instanceof Error ? err.message : "Email send failed.",
    };
  }
}

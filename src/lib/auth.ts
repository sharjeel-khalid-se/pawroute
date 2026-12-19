import crypto from "node:crypto";
import type { NextRequest } from "next/server";
import { signHmac, verifyHmac } from "@/lib/domain";

export const OPERATOR_COOKIE_NAME = "pawroute_op_session";

export function timingSafeStringEqual(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, "utf8");
  const bBuf = Buffer.from(b, "utf8");
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

export function createSignedNoShowToken(
  bookingId: string,
  ttlMs = 1000 * 60 * 60 * 24 * 14
): { exp: string; sig: string } {
  const exp = String(Date.now() + ttlMs);
  const sig = signHmac(`no-show:${bookingId}:${exp}`);
  return { exp, sig };
}

export function verifySignedNoShowToken(
  bookingId: string,
  exp: string | null | undefined,
  sig: string | null | undefined
): boolean {
  if (!exp || !sig) return false;
  const expNum = Number(exp);
  if (!Number.isFinite(expNum) || expNum <= Date.now()) return false;
  return verifyHmac(`no-show:${bookingId}:${exp}`, sig);
}

function getConfiguredPasscode(): string | null {
  const configured = process.env.OPERATOR_PASSCODE?.trim();
  if (!configured || configured === "choose_your_admin_password") {
    return null;
  }
  return configured;
}

export function isOperatorAuthorized(passcode: string | null | undefined): boolean {
  const configured = getConfiguredPasscode();
  if (!configured || !passcode) {
    return false;
  }
  return timingSafeStringEqual(passcode.trim(), configured);
}

function passcodeFingerprint(passcode: string): string {
  return crypto.createHash("sha256").update(passcode).digest("hex").slice(0, 12);
}

export function createOperatorSessionToken(ttlMs = 1000 * 60 * 60 * 24 * 7): string {
  const configured = getConfiguredPasscode();
  if (!configured) {
    throw new Error("OPERATOR_PASSCODE is not configured.");
  }
  const exp = String(Date.now() + ttlMs);
  const fp = passcodeFingerprint(configured);
  const sig = signHmac(`operator:${fp}:${exp}`);
  return `${exp}.${fp}.${sig}`;
}

export function verifyOperatorSessionToken(token: string | null | undefined): boolean {
  const configured = getConfiguredPasscode();
  if (!configured || !token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [exp, fp, sig] = parts;
  const expNum = Number(exp);
  if (!Number.isFinite(expNum) || expNum <= Date.now()) return false;
  if (!timingSafeStringEqual(fp, passcodeFingerprint(configured))) return false;
  return verifyHmac(`operator:${fp}:${exp}`, sig);
}

export function isOperatorRequestAuthorized(req: NextRequest): boolean {
  const headerPass = req.headers.get("x-operator-passcode");
  if (isOperatorAuthorized(headerPass)) {
    return true;
  }
  const sessionCookie = req.cookies.get(OPERATOR_COOKIE_NAME)?.value;
  return verifyOperatorSessionToken(sessionCookie);
}

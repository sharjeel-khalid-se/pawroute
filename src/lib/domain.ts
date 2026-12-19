import crypto from "node:crypto";

export type DogSize = "small" | "medium" | "large";
export type CoatCondition = "maintained" | "tangled" | "matted";

export interface PricingTier {
  low: number;
  high: number;
  mins: number;
}

export type PricingMap = Record<DogSize, PricingTier>;

export interface CoatBufferRules {
  tangledFee: number;
  tangledMins: number;
  mattedFee: number;
  mattedMins: number;
}

export interface EstimateResult {
  low: number;
  high: number;
  durationMinutes: number;
  surcharge: number;
  bufferLabel: string;
}

export function sanitizeZip(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, 5);
}

export function normalizeUsPhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}

export function calculateEstimate(
  pricing: PricingMap,
  rules: CoatBufferRules,
  size: DogSize,
  coat: CoatCondition
): EstimateResult {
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

export function sha256(text: string): string {
  return crypto.createHash("sha256").update(text).digest("hex");
}

function getWebhookSecret(): string {
  const secret = process.env.PAWROUTE_WEBHOOK_SECRET?.trim();
  if (secret && secret !== "replace_with_32_random_chars") {
    return secret;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("PAWROUTE_WEBHOOK_SECRET must be set in production");
  }
  return "dev-secret-change-me";
}

export function signHmac(data: string): string {
  return crypto.createHmac("sha256", getWebhookSecret()).update(data).digest("hex");
}

export function verifyHmac(data: string, sig: string): boolean {
  if (!sig) return false;
  const expected = signHmac(data);
  const expectedBuf = Buffer.from(expected, "utf8");
  const actualBuf = Buffer.from(sig, "utf8");
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

import { type NextRequest, NextResponse } from "next/server";
import { isOperatorRequestAuthorized } from "@/lib/auth";
import { normalizeUsPhone } from "@/lib/domain";
import { getSupabaseAdmin } from "@/lib/supabase";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_A2P = new Set(["day1_email_fallback", "pending_a2p", "approved"]);
const VALID_PLANS = new Set(["pilot_297", "standard_597"]);

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isOperatorRequestAuthorized(req)) {
    return NextResponse.json({ ok: false, error: "Unauthorized." }, { status: 401 });
  }

  const { id } = await context.params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ ok: false, error: "Invalid tenant ID." }, { status: 400 });
  }

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json({ ok: false, error: "Invalid JSON payload." }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body." }, { status: 400 });
  }

  const patch: Record<string, unknown> = {};

  if (typeof body.a2pStatus === "string") {
    const s = body.a2pStatus.trim();
    if (!VALID_A2P.has(s)) {
      return NextResponse.json({ ok: false, error: "Invalid A2P status." }, { status: 400 });
    }
    patch.a2p_status = s;
  }

  if (typeof body.planTier === "string") {
    const p = body.planTier.trim();
    if (!VALID_PLANS.has(p)) {
      return NextResponse.json({ ok: false, error: "Invalid plan tier." }, { status: 400 });
    }
    patch.plan_tier = p;
  }

  if (body.twilioNumber !== undefined) {
    const raw = typeof body.twilioNumber === "string" ? body.twilioNumber.trim() : "";
    if (!raw) {
      patch.twilio_number = null;
    } else {
      const normalized = normalizeUsPhone(raw);
      if (!normalized) {
        return NextResponse.json(
          { ok: false, error: "Twilio number must be a 10-digit US phone number." },
          { status: 400 }
        );
      }
      patch.twilio_number = normalized;
    }
  }

  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ ok: false, error: "No valid fields to update." }, { status: 400 });
  }

  try {
    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("tenants")
      .update(patch)
      .eq("id", id)
      .select("id, slug, a2p_status, twilio_number, plan_tier")
      .maybeSingle();

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }
    if (!data) {
      return NextResponse.json({ ok: false, error: "Tenant not found." }, { status: 404 });
    }

    return NextResponse.json({ ok: true, tenant: data });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update tenant.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

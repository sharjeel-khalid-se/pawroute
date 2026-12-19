import { type NextRequest, NextResponse } from "next/server";
import { timingSafeStringEqual } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { loadVanDashboardData } from "@/lib/van-data";

const SLUG_RE = /^[a-z0-9-]{1,64}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readVanToken(req: NextRequest): string {
  return (
    req.headers.get("x-van-token")?.trim() ||
    req.nextUrl.searchParams.get("key")?.trim() ||
    ""
  );
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const result = await loadVanDashboardData(slug, readVanToken(req));

  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
  }

  return NextResponse.json({ ok: true, ...result.data });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const cleanSlug = slug.trim().toLowerCase();
  if (!SLUG_RE.test(cleanSlug)) {
    return NextResponse.json({ ok: false, error: "Invalid business slug." }, { status: 400 });
  }

  const token = readVanToken(req);
  if (!token) {
    return NextResponse.json({ ok: false, error: "Missing van access key." }, { status: 401 });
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

  const action = typeof body.action === "string" ? body.action.trim() : "";
  const id = typeof body.id === "string" ? body.id.trim() : "";

  if (!UUID_RE.test(id)) {
    return NextResponse.json({ ok: false, error: "Invalid record ID." }, { status: 400 });
  }

  try {
    const sb = getSupabaseAdmin();
    const { data: tenant, error: tenantError } = await sb
      .from("tenants")
      .select("id, van_access_token")
      .eq("slug", cleanSlug)
      .maybeSingle();

    if (tenantError) {
      return NextResponse.json({ ok: false, error: tenantError.message }, { status: 500 });
    }
    if (!tenant) {
      return NextResponse.json({ ok: false, error: "Business not found." }, { status: 404 });
    }
    if (!timingSafeStringEqual(token, tenant.van_access_token)) {
      return NextResponse.json({ ok: false, error: "Invalid van access key." }, { status: 401 });
    }

    if (action === "complete_booking" || action === "cancel_booking") {
      const nextStatus = action === "complete_booking" ? "completed" : "canceled";
      const { data: updated, error: updateError } = await sb
        .from("bookings")
        .update({ status: nextStatus })
        .eq("id", id)
        .eq("tenant_id", tenant.id)
        .select("id, status")
        .maybeSingle();

      if (updateError) {
        return NextResponse.json({ ok: false, error: updateError.message }, { status: 500 });
      }
      if (!updated) {
        return NextResponse.json({ ok: false, error: "Booking not found." }, { status: 404 });
      }

      return NextResponse.json({ ok: true, id: updated.id, status: updated.status });
    }

    if (action === "notify_waitlist") {
      const { data: updated, error: updateError } = await sb
        .from("waitlist_leads")
        .update({
          status: "notified",
          notified_at: new Date().toISOString(),
        })
        .eq("id", id)
        .eq("tenant_id", tenant.id)
        .select("id, status, notified_at")
        .maybeSingle();

      if (updateError) {
        return NextResponse.json({ ok: false, error: updateError.message }, { status: 500 });
      }
      if (!updated) {
        return NextResponse.json({ ok: false, error: "Waitlist lead not found." }, { status: 404 });
      }

      return NextResponse.json({
        ok: true,
        id: updated.id,
        status: updated.status,
        notifiedAt: updated.notified_at,
      });
    }

    return NextResponse.json(
      { ok: false, error: "Unsupported action. Use complete_booking, cancel_booking, or notify_waitlist." },
      { status: 400 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update record.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

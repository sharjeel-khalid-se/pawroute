import { type NextRequest, NextResponse } from "next/server";
import { isOperatorRequestAuthorized } from "@/lib/auth";
import { OUTREACH_LEAD_PRESETS } from "@/lib/presets";
import { getSupabaseAdmin } from "@/lib/supabase";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function cleanText(raw: unknown, maxLen: number): string {
  return typeof raw === "string" ? raw.trim().slice(0, maxLen) : "";
}

export async function POST(req: NextRequest) {
  if (!isOperatorRequestAuthorized(req)) {
    return NextResponse.json({ ok: false, error: "Unauthorized." }, { status: 401 });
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

  try {
    const sb = getSupabaseAdmin();

    if (body.action === "seed_13") {
      const { data: existing, error: fetchError } = await sb
        .from("outreach_leads")
        .select("business_name");

      if (fetchError) {
        return NextResponse.json({ ok: false, error: fetchError.message }, { status: 500 });
      }

      const existingNames = new Set(
        (existing ?? []).map((r) => r.business_name.trim().toLowerCase())
      );

      const toInsert = OUTREACH_LEAD_PRESETS.filter(
        (p) => !existingNames.has(p.businessName.trim().toLowerCase())
      ).map((p) => ({
        business_name: p.businessName,
        owner_name: p.ownerName || null,
        location: p.area,
        channel: p.channel,
        ig_handle: p.igHandle || null,
        email: p.email || null,
        phone: p.phone || null,
        booking_signal: p.bookingSignal,
        cold_dm: p.coldDm,
        follow_up_day3: p.followUpDay3,
        follow_up_day7: p.followUpDay7,
        status: p.defaultStatus || "To Contact",
        reply_notes: p.notes || null,
        demo_preset: p.id,
      }));

      if (toInsert.length > 0) {
        const { error: insertError } = await sb.from("outreach_leads").insert(toInsert);
        if (insertError) {
          return NextResponse.json({ ok: false, error: insertError.message }, { status: 500 });
        }
      }

      return NextResponse.json({
        ok: true,
        inserted: toInsert.length,
        totalPresets: OUTREACH_LEAD_PRESETS.length,
      });
    }

    const businessName = cleanText(body.businessName, 120);
    if (!businessName) {
      return NextResponse.json({ ok: false, error: "Business name is required." }, { status: 400 });
    }

    const { data, error } = await sb
      .from("outreach_leads")
      .insert({
        business_name: businessName,
        owner_name: cleanText(body.ownerName, 80) || null,
        location: cleanText(body.location, 80) || null,
        channel: cleanText(body.channel, 60) || "Instagram DM",
        ig_handle: cleanText(body.igHandle, 60) || null,
        email: cleanText(body.email, 120) || null,
        phone: cleanText(body.phone, 40) || null,
        booking_signal: cleanText(body.bookingSignal, 200) || null,
        cold_dm: cleanText(body.coldDm, 1200) || null,
        follow_up_day3: cleanText(body.followUpDay3, 800) || null,
        follow_up_day7: cleanText(body.followUpDay7, 800) || null,
        status: cleanText(body.status, 40) || "To Contact",
        reply_notes: cleanText(body.replyNotes, 500) || null,
        demo_preset: cleanText(body.demoPreset, 64) || null,
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, lead: data }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to save lead.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  if (!isOperatorRequestAuthorized(req)) {
    return NextResponse.json({ ok: false, error: "Unauthorized." }, { status: 401 });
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

  const id = cleanText(body.id, 64);
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ ok: false, error: "Invalid lead ID." }, { status: 400 });
  }

  const patch: Record<string, unknown> = {};
  if (typeof body.status === "string") {
    patch.status = cleanText(body.status, 40) || "To Contact";
  }
  if (body.replyNotes !== undefined) {
    patch.reply_notes = cleanText(body.replyNotes, 600) || null;
  }

  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ ok: false, error: "Nothing to update." }, { status: 400 });
  }

  try {
    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("outreach_leads")
      .update(patch)
      .eq("id", id)
      .select()
      .maybeSingle();

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }
    if (!data) {
      return NextResponse.json({ ok: false, error: "Lead not found." }, { status: 404 });
    }

    return NextResponse.json({ ok: true, lead: data });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update lead.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

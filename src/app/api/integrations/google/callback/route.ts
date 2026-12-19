import { type NextRequest, NextResponse } from "next/server";
import { getAppBaseUrl } from "@/lib/comms";
import { verifyHmac } from "@/lib/domain";
import { exchangeGoogleCode, isGoogleCalendarConfigured } from "@/lib/gcal";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code")?.trim() || "";
  const stateParam = req.nextUrl.searchParams.get("state")?.trim() || "";
  const oauthError = req.nextUrl.searchParams.get("error");

  if (oauthError) {
    return NextResponse.json(
      { ok: false, error: `Google authorization canceled: ${oauthError}` },
      { status: 400 }
    );
  }

  if (!code || !stateParam) {
    return NextResponse.json(
      { ok: false, error: "Missing OAuth code or state parameter." },
      { status: 400 }
    );
  }

  if (!isGoogleCalendarConfigured()) {
    return NextResponse.json(
      { ok: false, error: "Google Calendar OAuth credentials are missing." },
      { status: 503 }
    );
  }

  let stateObj: { slug?: string; exp?: string; sig?: string };
  try {
    stateObj = JSON.parse(Buffer.from(stateParam, "base64url").toString("utf8")) as {
      slug?: string;
      exp?: string;
      sig?: string;
    };
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid OAuth state." }, { status: 400 });
  }

  const slug = (stateObj.slug ?? "").trim().toLowerCase();
  const exp = stateObj.exp ?? "";
  const sig = stateObj.sig ?? "";

  if (!slug || !Number.isFinite(Number(exp)) || Number(exp) <= Date.now()) {
    return NextResponse.json({ ok: false, error: "Expired OAuth state. Try again." }, { status: 400 });
  }
  if (!verifyHmac(`gcal:${slug}:${exp}`, sig)) {
    return NextResponse.json({ ok: false, error: "Invalid OAuth state signature." }, { status: 403 });
  }

  try {
    const baseUrl = getAppBaseUrl(req);
    const tokens = await exchangeGoogleCode({ baseUrl, code });
    const sb = getSupabaseAdmin();

    const { data: tenant, error: tenantError } = await sb
      .from("tenants")
      .select("id, slug, van_access_token")
      .eq("slug", slug)
      .maybeSingle();

    if (tenantError || !tenant) {
      return NextResponse.json({ ok: false, error: "Business not found." }, { status: 404 });
    }

    if (tokens.refreshToken) {
      const { error: updateError } = await sb
        .from("tenants")
        .update({ gcal_refresh_token: tokens.refreshToken })
        .eq("id", tenant.id);

      if (updateError) {
        return NextResponse.json({ ok: false, error: updateError.message }, { status: 500 });
      }
    }

    const redirectUrl = `${baseUrl}/van/${encodeURIComponent(tenant.slug)}?key=${encodeURIComponent(
      tenant.van_access_token
    )}&gcal=connected`;
    return NextResponse.redirect(redirectUrl);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to connect Google Calendar.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

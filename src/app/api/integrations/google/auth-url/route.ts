import { type NextRequest, NextResponse } from "next/server";
import { isOperatorAuthorized, timingSafeStringEqual } from "@/lib/auth";
import { getAppBaseUrl } from "@/lib/comms";
import { signHmac } from "@/lib/domain";
import { buildGoogleOAuthUrl, isGoogleCalendarConfigured } from "@/lib/gcal";
import { getSupabaseAdmin } from "@/lib/supabase";

const SLUG_RE = /^[a-z0-9-]{1,64}$/;

export async function GET(req: NextRequest) {
  const slug = (req.nextUrl.searchParams.get("slug") ?? "").trim().toLowerCase();
  const key = (req.nextUrl.searchParams.get("key") ?? "").trim();
  const format = req.nextUrl.searchParams.get("format");

  if (!SLUG_RE.test(slug)) {
    return NextResponse.json({ ok: false, error: "Invalid business slug." }, { status: 400 });
  }

  if (!isGoogleCalendarConfigured()) {
    return NextResponse.json(
      {
        ok: false,
        configured: false,
        error:
          "Google Calendar OAuth is not configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to .env.local.",
      },
      { status: 503 }
    );
  }

  try {
    const sb = getSupabaseAdmin();
    const { data: tenant, error } = await sb
      .from("tenants")
      .select("id, slug, van_access_token")
      .eq("slug", slug)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }
    if (!tenant) {
      return NextResponse.json({ ok: false, error: "Business not found." }, { status: 404 });
    }

    const operatorPass = req.headers.get("x-operator-passcode");
    const authorized =
      (Boolean(key) && timingSafeStringEqual(key, tenant.van_access_token)) ||
      isOperatorAuthorized(operatorPass);

    if (!authorized) {
      return NextResponse.json({ ok: false, error: "Unauthorized." }, { status: 401 });
    }

    const exp = String(Date.now() + 1000 * 60 * 15);
    const sig = signHmac(`gcal:${tenant.slug}:${exp}`);
    const state = Buffer.from(JSON.stringify({ slug: tenant.slug, exp, sig }), "utf8").toString(
      "base64url"
    );

    const authUrl = buildGoogleOAuthUrl({
      baseUrl: getAppBaseUrl(req),
      state,
    });

    if (format === "json") {
      return NextResponse.json({ ok: true, authUrl });
    }
    return NextResponse.redirect(authUrl);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not start Google Calendar OAuth.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

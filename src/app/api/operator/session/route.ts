import { NextResponse } from "next/server";
import {
  createOperatorSessionToken,
  isOperatorAuthorized,
  OPERATOR_COOKIE_NAME,
} from "@/lib/auth";

export async function POST(req: Request) {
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

  const configured = process.env.OPERATOR_PASSCODE?.trim();
  if (!configured || configured === "choose_your_admin_password") {
    return NextResponse.json(
      {
        ok: false,
        error: "Set a real OPERATOR_PASSCODE inside .env.local before signing in.",
      },
      { status: 503 }
    );
  }

  const passcode = typeof body.passcode === "string" ? body.passcode : "";
  if (!isOperatorAuthorized(passcode)) {
    return NextResponse.json({ ok: false, error: "Invalid operator passcode." }, { status: 401 });
  }

  const token = createOperatorSessionToken();
  const isHttps =
    req.headers.get("x-forwarded-proto") === "https" ||
    new URL(req.url).protocol === "https:";
  const res = NextResponse.json({ ok: true });
  res.cookies.set(OPERATOR_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(OPERATOR_COOKIE_NAME);
  return res;
}

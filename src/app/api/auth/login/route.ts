import { NextRequest, NextResponse } from "next/server";
import { isAuthConfigured, SESSION_COOKIE_NAME, SESSION_TTL_SECONDS, signSessionToken } from "@/lib/auth";
import {
  checkLoginRateLimit,
  clearLoginFailures,
  recordLoginFailure,
  verifyOperatorPin,
} from "@/lib/password";

function getClientKey(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim() || "local";
  }
  return req.headers.get("x-real-ip")?.trim() || "local";
}

function shouldUseSecureCookie(req: NextRequest): boolean {
  if (process.env.COOKIE_SECURE === "true") return true;
  if (process.env.COOKIE_SECURE === "false") return false;
  const proto = req.headers.get("x-forwarded-proto") || req.nextUrl.protocol.replace(":", "");
  return proto === "https";
}

export async function POST(req: NextRequest) {
  const config = isAuthConfigured();
  if (!config.ok) {
    return NextResponse.json(
      { error: config.reason || "Server PIN authentication is not configured." },
      { status: 503 }
    );
  }

  const clientKey = getClientKey(req);
  const limit = checkLoginRateLimit(clientKey);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `Too many failed attempts. Try again in ${limit.retryAfterSec}s.` },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } }
    );
  }

  let body: { pin?: unknown };
  try {
    body = (await req.json()) as { pin?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const pin = typeof body.pin === "string" ? body.pin.trim() : "";
  if (!/^\d{4,12}$/.test(pin)) {
    return NextResponse.json({ error: "PIN must be 4 to 12 numeric digits." }, { status: 400 });
  }

  if (!verifyOperatorPin(pin)) {
    recordLoginFailure(clientKey);
    return NextResponse.json({ error: "Invalid operator PIN." }, { status: 401 });
  }

  clearLoginFailures(clientKey);
  const token = await signSessionToken("operator");

  const response = NextResponse.json({ ok: true });
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
    secure: shouldUseSecureCookie(req),
  });

  return response;
}

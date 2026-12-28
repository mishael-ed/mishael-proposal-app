import { NextResponse } from "next/server";
import { config } from "@/lib/server/config";
import { AppError, errorResponse } from "@/lib/server/errors";
import { safeEqual } from "@/lib/server/hash";
import { readJson } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/ratelimit";
import { SESSION_COOKIE, SESSION_TTL_MS, signSession } from "@/lib/session";
import { sessionSecret } from "@/lib/server/auth";

export async function POST(req: Request) {
  try {
    rateLimit(req, "login", 8);
    const body = await readJson(req, 2_000);
    const required = config.appPasscode();
    if (!required) throw new AppError("auth_not_configured", "Sign-in isn't configured (APP_PASSCODE is not set).", 503);
    const given = typeof body.passcode === "string" ? body.passcode : "";
    if (!safeEqual(given, required)) throw new AppError("bad_passcode", "That passcode is wrong.", 401);
    const res = NextResponse.json({ ok: true });
    res.cookies.set(SESSION_COOKIE, await signSession(sessionSecret()!), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: SESSION_TTL_MS / 1000,
    });
    return res;
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(SESSION_COOKIE);
  return res;
}

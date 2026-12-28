import { NextResponse } from "next/server";
import { checkPassword, sessionSecret } from "@/lib/server/auth";
import { AppError, errorResponse } from "@/lib/server/errors";
import { readJson } from "@/lib/server/http";
import { assertNotLockedOut, recordFailure } from "@/lib/server/lockout";
import { rateLimit } from "@/lib/server/ratelimit";
import { SESSION_COOKIE, SESSION_TTL_MS, signSession } from "@/lib/session";

export async function POST(req: Request) {
  try {
    rateLimit(req, "login", 8);
    const body = await readJson(req, 2_000);
    const email = typeof body.email === "string" ? body.email : "";
    const password = typeof body.password === "string" ? body.password : "";
    await assertNotLockedOut(email);
    const user = await checkPassword(email, password);
    if (!user) await recordFailure(email);
    // One message for both, so it doesn't confirm which emails have accounts.
    if (!user) throw new AppError("bad_login", "That email or password is wrong.", 401);
    const res = NextResponse.json({ user });
    res.cookies.set(SESSION_COOKIE, await signSession(sessionSecret(), user.email), {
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

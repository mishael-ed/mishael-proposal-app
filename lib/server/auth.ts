import "server-only";
import { scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { SESSION_COOKIE, verifySession } from "../session";
import type { User } from "../types";
import { config } from "./config";
import { AppError } from "./errors";

/**
 * Accounts live in the APP_USERS environment variable as JSON, with scrypt password hashes
 * (create entries with scripts/make-user.mjs). No sign-up and no reset: an admin manages them.
 */
interface Account extends User {
  hash: string; // "scrypt:<salt hex>:<key hex>"
}

const derive = promisify(scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

function accounts(): Account[] {
  const raw = config.appUsers();
  if (!raw) throw new AppError("auth_not_configured", "Sign-in isn't configured (APP_USERS is not set).", 503);
  try {
    const list = JSON.parse(raw) as Account[];
    const ok = Array.isArray(list) && list.every((a) => a.email && a.name && a.hash && (a.role === "salesperson" || a.role === "manager"));
    if (!ok) throw new Error("bad shape");
    return list.map((a) => ({ ...a, email: a.email.toLowerCase() }));
  } catch {
    throw new AppError("auth_not_configured", "Sign-in is misconfigured (APP_USERS isn't valid).", 503);
  }
}

export function sessionSecret(): string {
  const s = config.sessionSecret();
  if (!s) throw new AppError("auth_not_configured", "Sign-in isn't configured (SESSION_SECRET is not set).", 503);
  return s;
}

const publicUser = ({ email, name, role }: Account): User => ({ email, name, role });

export async function checkPassword(email: string, password: string): Promise<User | null> {
  const account = accounts().find((a) => a.email === email.trim().toLowerCase());
  // Hash even for an unknown email, so response time doesn't reveal which emails exist.
  const [, salt, key] = (account?.hash ?? `scrypt:00:${"00".repeat(64)}`).split(":");
  const expected = Buffer.from(key ?? "", "hex");
  const actual = await derive(password, Buffer.from(salt ?? "", "hex"), 64);
  const match = expected.length === actual.length && timingSafeEqual(expected, actual);
  return account && match ? publicUser(account) : null;
}

function safeDecode(v: string) {
  try {
    return decodeURIComponent(v);
  } catch {
    return undefined; // a mangled cookie is just "not signed in"
  }
}

export async function requireUser(req: Request): Promise<User> {
  const cookie = req.headers.get("cookie")?.match(new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`))?.[1];
  // The raw header is URL-encoded (proxy.ts gets it already decoded from req.cookies).
  const email = await verifySession(sessionSecret(), cookie && safeDecode(cookie));
  const account = email ? accounts().find((a) => a.email === email) : undefined;
  if (!account) throw new AppError("unauthorized", "Sign in first.", 401);
  return publicUser(account);
}

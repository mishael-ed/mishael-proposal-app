import "server-only";
import { NextResponse } from "next/server";
import type { ApiErrorBody } from "../types";

/**
 * An error the user can act on. `message` is plain language and safe to show anyone.
 * `detail` is the technical cause for debugging. It is shown to logged-in staff only and
 * never contains secrets: callers pass in error messages, not request headers or keys.
 */
/** Strips anything shaped like a credential before text is shown or logged. */
export const redact = (s: string) => s.replace(/\b(sk-ant-|sb_secret_|sb_publishable_|re_)[A-Za-z0-9_-]{6,}|\bBearer\s+[A-Za-z0-9._-]+|\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9._-]+/g, "[redacted]");

export class AppError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 400,
    public opts: { step?: string; run_id?: string; proposal_id?: string; fields?: Record<string, string>; detail?: string } = {},
  ) {
    super(message);
  }
}

export function errorResponse(err: unknown): NextResponse<ApiErrorBody> {
  if (err instanceof AppError) {
    const detail = err.opts.detail ? redact(err.opts.detail) : undefined;
    return NextResponse.json({ error: { code: err.code, message: err.message, ...err.opts, detail } }, { status: err.status });
  }
  // The cause stays in the server log. Whoever is looking may not be signed in.
  const reference = Math.random().toString(36).slice(2, 8).toUpperCase();
  console.error(`[unhandled ${reference}]`, redact(err instanceof Error ? (err.stack ?? err.message) : String(err)));
  return NextResponse.json(
    { error: { code: "internal_error", message: `Something went wrong on the server (reference ${reference}). Reload to see what was saved before trying again.` } },
    { status: 500 },
  );
}

/** Short, safe description of any thrown value for logs and the event trail. */
export function describe(err: unknown): string {
  if (err instanceof AppError) return redact(`${err.code}: ${err.message}${err.opts.detail ? ` (${err.opts.detail})` : ""}`);
  if (err instanceof Error) return redact(`${err.name}: ${err.message}`).slice(0, 800);
  return redact(String(err)).slice(0, 800);
}

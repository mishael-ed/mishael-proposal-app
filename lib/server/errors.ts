import "server-only";
import { NextResponse } from "next/server";
import type { ApiErrorBody } from "../types";

/**
 * An error the user can act on. `message` is plain language and safe to show anyone.
 * `detail` is the technical cause for debugging. It is shown to logged-in staff only and
 * never contains secrets: callers pass in error messages, not request headers or keys.
 */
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
    return NextResponse.json({ error: { code: err.code, message: err.message, ...err.opts } }, { status: err.status });
  }
  console.error("[unhandled]", err);
  return NextResponse.json(
    {
      error: {
        code: "internal_error",
        message: "Something went wrong on the server. The error has been logged.",
        detail: err instanceof Error ? err.message.slice(0, 500) : String(err).slice(0, 500),
      },
    },
    { status: 500 },
  );
}

/** Short, safe description of any thrown value for logs and the event trail. */
export function describe(err: unknown): string {
  if (err instanceof AppError) return `${err.code}: ${err.message}${err.opts.detail ? ` (${err.opts.detail})` : ""}`;
  if (err instanceof Error) return `${err.name}: ${err.message}`.slice(0, 800);
  return String(err).slice(0, 800);
}

// Time limits that have to agree with each other. Pure.

/** One AI attempt. */
export const AI_TIMEOUT_MS = 75_000;
/** The first try plus one retry. The SDK waits with exponential backoff and jitter between them. */
export const AI_ATTEMPTS = 2;
/**
 * Time a request with several AI calls in a row may spend on them. Below the routes' 180 s
 * maxDuration, so it stops itself and records why instead of being cut off mid-way.
 */
export const AI_BUDGET_MS = 150_000;
export const MAX_SECTION_CHARS = 20_000;
/** Longer than any request is allowed to run, so work this old has certainly stopped. */
export const STUCK_AFTER_MS = 4 * 60 * 1000;

export const isStale = (iso: string, now = Date.now()) => now - Date.parse(iso) > STUCK_AFTER_MS;

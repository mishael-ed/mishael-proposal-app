import "server-only";
import { AppError } from "./errors";

// Per-instance sliding window. On serverless each instance has its own memory, so this is a
// speed bump against double-clicks and scripted abuse, not a hard guarantee. The hard cost
// guard is the daily AI cap, which is counted in the shared database.
const hits = new Map<string, number[]>();

export function rateLimit(req: Request, bucket: string, max: number, windowMs = 60_000) {
  // RATE_LIMIT_SCALE lets the automated test suite run many cases a minute. Default 1.
  max = Math.max(1, Math.round(max * (Number(process.env.RATE_LIMIT_SCALE) || 1)));
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) {
    throw new AppError("rate_limited", "Too many requests in a short time. Wait a minute and try again.", 429);
  }
  recent.push(now);
  hits.set(key, recent);
  // Every new address adds an entry. Drop the ones with nothing recent so memory can't keep growing.
  if (hits.size > 5_000) {
    for (const [k, times] of hits) if (!times.some((t) => now - t < windowMs)) hits.delete(k);
  }
}

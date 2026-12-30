import { afterEach, describe, expect, it } from "vitest";
import { callLimits } from "@/lib/server/ai";
import { config } from "@/lib/server/config";
import { rateLimit } from "@/lib/server/ratelimit";
import { AI_BUDGET_MS, AI_TIMEOUT_MS } from "@/lib/limits";

const saved = process.env.MAX_AI_CALLS_PER_DAY;
afterEach(() => {
  if (saved === undefined) delete process.env.MAX_AI_CALLS_PER_DAY;
  else process.env.MAX_AI_CALLS_PER_DAY = saved;
});

describe("a mistyped daily AI limit can't turn the limit off", () => {
  it("uses the number when it is one", () => {
    process.env.MAX_AI_CALLS_PER_DAY = "25";
    expect(config.maxAiCallsPerDay()).toBe(25);
  });
  it("falls back to 80 for text, a negative or a blank", () => {
    for (const bad of ["abc", "-5", "80 calls", "Infinity"]) {
      process.env.MAX_AI_CALLS_PER_DAY = bad;
      expect(config.maxAiCallsPerDay()).toBe(80);
    }
    process.env.MAX_AI_CALLS_PER_DAY = " ";
    expect(config.maxAiCallsPerDay()).toBe(80);
  });
  it("0 still means no AI calls", () => {
    process.env.MAX_AI_CALLS_PER_DAY = "0";
    expect(config.maxAiCallsPerDay()).toBe(0);
  });
});

describe("several AI calls in one request stop before the server cuts them off", () => {
  const now = 1_000_000;
  it("a single call keeps the normal limits", () => {
    expect(callLimits(undefined, now)).toEqual({ timeout: AI_TIMEOUT_MS, maxRetries: 1 });
  });
  it("both attempts of a call always fit in the time left", () => {
    for (const left of [AI_BUDGET_MS, 120_000, 80_000, 45_000]) {
      const { timeout, maxRetries } = callLimits(now + left, now);
      expect(timeout * (maxRetries + 1) + 5_000).toBeLessThanOrEqual(left);
    }
  });
  it("with too little time left it stops with a reason instead of starting", () => {
    expect(() => callLimits(now + 30_000, now)).toThrow(/too slow to finish this in time/);
    expect(() => callLimits(now - 1, now)).toThrow(/Nothing was changed/);
  });
  it("the whole budget fits inside the 180 s the route is allowed", () => {
    expect(AI_BUDGET_MS).toBeLessThanOrEqual(180_000 - 20_000);
  });
});

describe("the request limiter", () => {
  const req = (ip: string) => new Request("http://x", { headers: { "x-forwarded-for": ip } });
  it("still blocks the request over the limit", () => {
    for (let i = 0; i < 3; i++) rateLimit(req("10.0.0.1"), "guard-test", 3);
    expect(() => rateLimit(req("10.0.0.1"), "guard-test", 3)).toThrow(/Too many requests/);
  });
  it("keeps working after thousands of different addresses", () => {
    for (let i = 0; i < 6_000; i++) rateLimit(req(`10.1.${i >> 8}.${i & 255}`), "guard-many", 3);
    expect(() => rateLimit(req("10.0.0.2"), "guard-many", 3)).not.toThrow();
  });
});

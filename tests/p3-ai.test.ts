import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { structuralProblems } from "@/lib/check-ai";
import { AI_ATTEMPTS, AI_TIMEOUT_MS, isStale, STUCK_AFTER_MS } from "@/lib/limits";

const limit = (file: string) => Number(/maxDuration = (\d+)/.exec(readFileSync(file, "utf8"))![1]) * 1000;

describe("AI calls finish or fail cleanly", () => {
  it.each(["app/api/proposals/route.ts", "app/api/proposals/[id]/generate/route.ts", "app/api/proposals/[id]/sections/[key]/route.ts", "app/api/transcript/route.ts"])("%s outlasts every attempt, with time to save the failure", (file) => {
    expect(limit(file)).toBeGreaterThanOrEqual(AI_TIMEOUT_MS * AI_ATTEMPTS + 20_000);
    expect(limit(file)).toBeLessThanOrEqual(300_000);
  });
  it("counts a generation as stuck only after any request must have ended", () => {
    expect(STUCK_AFTER_MS).toBeGreaterThanOrEqual(limit("app/api/proposals/route.ts"));
    const now = Date.parse("2026-12-28T12:00:00Z");
    expect(isStale("2026-12-28T11:50:00Z", now)).toBe(true);
    expect(isStale("2026-12-28T11:59:00Z", now)).toBe(false);
  });
  it("rejects a section far longer than a section can be", () => {
    expect(structuralProblems({ a: "word ".repeat(5_000) }).map((p) => p.problem).join()).toMatch(/too long/);
  });
});

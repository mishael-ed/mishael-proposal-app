import { afterEach, describe, expect, it, vi } from "vitest";
import { validateIntake } from "@/lib/intake";
import { COMPLETE_SAMPLE } from "@/lib/samples";

const err = (date_of_call: string) => validateIntake({ ...COMPLETE_SAMPLE, date_of_call }).errors.date_of_call;
afterEach(() => vi.useRealTimers());

describe("P1-3: a call can't be in the future, judged in Lagos", () => {
  it("rejects future dates", () => {
    vi.useFakeTimers({ now: new Date("2026-12-28T12:00:00Z") });
    expect(err("2030-01-01")).toBeDefined();
    expect(err("2026-12-29")).toBeDefined();
    expect(err("2026-12-28")).toBeUndefined();
  });
  it("uses Lagos time, an hour ahead of UTC", () => {
    vi.useFakeTimers({ now: new Date("2026-12-28T23:30:00Z") });
    expect(err("2026-12-29")).toBeUndefined();
  });
});

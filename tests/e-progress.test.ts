import { describe, expect, it } from "vitest";
import { isActive, startActivity } from "@/lib/activity";
import { progressAt } from "@/lib/progress";

describe("the progress bar is honest about not knowing", () => {
  it("only moves forwards and never claims to be finished", () => {
    let last = -1;
    for (const s of [0, 1, 5, 10, 30, 120, 3600]) {
      const at = progressAt(s, 10);
      expect(at).toBeGreaterThanOrEqual(last);
      expect(at).toBeLessThanOrEqual(95);
      last = at;
    }
  });
  it("is most of the way at the usual time", () => expect(progressAt(10, 10)).toBeGreaterThan(60));
});

describe("the top bar shows while anything is in flight", () => {
  it("stays on until every request has finished, even if one reports twice", () => {
    const a = startActivity();
    const b = startActivity();
    a();
    a();
    expect(isActive()).toBe(true);
    b();
    expect(isActive()).toBe(false);
  });
});

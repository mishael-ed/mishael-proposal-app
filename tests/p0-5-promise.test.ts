import { describe, expect, it } from "vitest";
import { promiseWarnings } from "@/lib/checks";

describe("P0-5: promises need a human to confirm them", () => {
  it.each(["We offer a full refund guarantee.", "Support is free.", "Unlimited revisions are included.", "A penalty applies if we are late.", "We guarantee uptime.", "Training at no extra cost.", "Money-back if unhappy.", "Includes a 12-month warranty.", "Complimentary onboarding."])("flags %s", (t) => {
    expect(promiseWarnings(t).length).toBeGreaterThan(0);
  });
  it.each(["Feel free to reach out.", "This will free up your coordinators.", "Let your team focus on exceptions.", "A hands-free workflow."])("leaves %s alone", (t) => {
    expect(promiseWarnings(t)).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { validateIntake } from "@/lib/intake";
import { COMPLETE_SAMPLE } from "@/lib/samples";

const err = (proposed_timeline: string) => validateIntake({ ...COMPLETE_SAMPLE, proposed_timeline }).errors.proposed_timeline;

describe("P1-1: two competing timelines are blocked", () => {
  it.each(["2 weeks, or maybe 6 months", "3 weeks or 5 weeks", "maybe 4 weeks, perhaps 2 months", "six weeks or three months"])("blocks %s", (t) => expect(err(t)).toBeDefined());
  it.each(["6 weeks", "4-6 weeks", "4 to 6 weeks", "between 4 and 6 weeks", "6 weeks: 1 week discovery, 3 weeks build, 2 weeks pilot", "6 weeks or less", "3 weeks, starting in January or as soon as you sign"])("accepts %s", (t) => expect(err(t)).toBeUndefined());
});

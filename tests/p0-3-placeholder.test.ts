import { describe, expect, it } from "vitest";
import { validateIntake } from "@/lib/intake";
import { blockingIssues, buildDeterministicSections, makeSection } from "@/lib/sections";
import { COMPLETE_SAMPLE } from "@/lib/samples";

const intake = validateIntake(COMPLETE_SAMPLE).intake;
const issues = (key: "introduction" | "deliverables" | "project_scope", content: string) =>
  blockingIssues({ intake, sections: [makeSection(key, content)] }).map((i) => i.message);

describe("P0-3: placeholder and near-empty sections are blocked", () => {
  it.each(["x", "TBD", "XXX", "NEEDS INPUT", "needs input: the scope of the work we will do for you next quarter", "- ...", "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx", "We will deliver the items listed here: TBD, then training for your team and handover."])("blocks %s", (text) => {
    expect(issues("introduction", text).length).toBeGreaterThan(0);
  });
  it("accepts short but real content", () => {
    expect(issues("deliverables", "- Order intake workflow\n- Staff training session")).toEqual([]);
    expect(issues("project_scope", "We will automate order intake from your shared inbox into your TMS.")).toEqual([]);
  });
  it("accepts the template sections as they are", () => {
    const fixed = buildDeterministicSections(intake);
    const sections = [makeSection("timeline", fixed.timeline), makeSection("pricing", fixed.pricing), makeSection("next_steps", fixed.next_steps)];
    expect(blockingIssues({ intake, sections })).toEqual([]);
  });
  it("blocks a pricing section that no longer matches the price field", () => {
    const sections = [makeSection("pricing", "The estimated cost for this engagement is:\n\n$1 only")];
    expect(blockingIssues({ intake, sections }).map((i) => i.message).join()).toMatch(/doesn't match/);
  });
});

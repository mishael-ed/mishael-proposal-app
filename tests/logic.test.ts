import { describe, expect, it } from "vitest";
import { extractFigures, structuralProblems, unsupportedFigures } from "@/lib/check-ai";
import { validateIntake } from "@/lib/intake";
import { markdownToHtml } from "@/lib/markdown";
import { blockingIssues, buildDeterministicSections, findGaps, makeSection, proposalMarkdown } from "@/lib/sections";
import { signSession, verifySession } from "@/lib/session";
import { COMPLETE_SAMPLE, MISSING_INFO_SAMPLE } from "@/lib/samples";

describe("intake validation", () => {
  it("accepts a complete intake with nothing missing", () => {
    const r = validateIntake(COMPLETE_SAMPLE);
    expect(r.errors).toEqual({});
    expect(r.missing).toEqual([]);
  });

  it("treats blanks and placeholders like TBD as missing, never as values", () => {
    const r = validateIntake(MISSING_INFO_SAMPLE);
    expect(r.errors).toEqual({});
    expect(r.intake.estimated_pricing).toBeNull(); // ""
    expect(r.missing).toEqual(expect.arrayContaining(["client_email", "proposed_timeline", "estimated_pricing"]));
    // A placeholder in a box the draft is written from counts as empty, and stops the draft.
    const t = validateIntake({ ...COMPLETE_SAMPLE, recommended_services: "TBD" });
    expect(t.intake.recommended_services).toBeNull();
    expect(t.errors.recommended_services).toMatch(/required/);
  });

  it("needs the client, the goals and the services before a draft is written, so no AI call is spent guessing", () => {
    const r = validateIntake({ ...COMPLETE_SAMPLE, client_name: "", goals_and_objectives: null, recommended_services: "" });
    expect(Object.keys(r.errors).sort()).toEqual(["client_name", "goals_and_objectives", "recommended_services"]);
    // These can be added later, so they never stop a draft.
    expect(validateIntake({ ...COMPLETE_SAMPLE, client_email: "", date_of_call: "", proposed_timeline: "", estimated_pricing: "" }).errors).toEqual({});
  });

  it("refuses to generate without the facts a proposal can't be invented without", () => {
    const r = validateIntake({ ...COMPLETE_SAMPLE, project_scope: "  ", client_needs_summary: "n/a" });
    expect(Object.keys(r.errors).sort()).toEqual(["client_needs_summary", "project_scope"]);
  });

  it("rejects empty input, wrong types, bad emails and impossible dates", () => {
    expect(Object.keys(validateIntake({}).errors).length).toBe(7);
    expect(Object.keys(validateIntake(null).errors).length).toBe(7);
    const r = validateIntake({ ...COMPLETE_SAMPLE, client_email: "amara@", date_of_call: "2026-02-30", company_name: { x: 1 } });
    expect(r.errors.client_email).toBeDefined();
    expect(r.errors.date_of_call).toBeDefined();
    expect(r.errors.company_name).toMatch(/must be text/);
  });

  it("refuses oversized supporting material instead of silently truncating it", () => {
    const r = validateIntake(COMPLETE_SAMPLE, "x".repeat(40_001));
    expect(r.errors.supporting_material).toMatch(/limit/);
  });
});

describe("deterministic sections", () => {
  it("copies price and timeline verbatim and marks gaps when missing (missing is not zero)", () => {
    const full = buildDeterministicSections(validateIntake(COMPLETE_SAMPLE).intake);
    expect(full.pricing).toContain("$14,500 fixed fee, paid 50% at kickoff and 50% at handover");
    const gappy = buildDeterministicSections(validateIntake(MISSING_INFO_SAMPLE).intake);
    expect(findGaps(gappy.pricing)).toEqual(["Estimated pricing"]);
    expect(gappy.pricing).not.toMatch(/\$0|\b0\b/);
  });

  it("blocks approval while gaps, unchecked figures or a missing email remain", () => {
    const intake = validateIntake(MISSING_INFO_SAMPLE).intake;
    const sections = [makeSection("introduction", "Hello [[NEEDS INPUT: goals]]"), makeSection("deliverables", "We save 40%", ["40%"])];
    const issues = blockingIssues({ intake, sections }).map((i) => i.message).join(" | ");
    expect(issues).toMatch(/Client email is missing/);
    expect(issues).toMatch(/needs input: goals/);
    expect(issues).toMatch(/item\(s\) to check/);
  });

  it("produces the template structure", () => {
    const intake = validateIntake(COMPLETE_SAMPLE).intake;
    const md = proposalMarkdown({ intake, sections: [] });
    for (const h of ["# Proposal for Brightpath Logistics", "## 1. Introduction", "### Project Scope", "### Recommended Approach", "## 3. Deliverables", "## 4. Timeline", "## 5. Pricing", "## 6. Next Steps"]) {
      expect(md).toContain(h);
    }
    expect(md).toContain("Date: 22 December 2026");
  });
});

describe("AI output checks", () => {
  const source = "Cut manual entry by at least 70%. 6 weeks: 1 week discovery, 3 weeks build. $14,500 fixed fee. about eight weeks";

  it("finds money, percentages and durations", () => {
    expect(extractFigures("Save $12,000 and 40% in 3 weeks, a 2x gain")).toEqual(expect.arrayContaining(["$12,000", "40%", "3 weeks", "2x"]));
  });

  it("passes figures that come from the intake, including word numbers", () => {
    expect(unsupportedFigures("We aim to cut entry by 70% over 6 weeks for $14,500, roughly 8 weeks at most", source)).toEqual([]);
  });

  it("flags invented figures", () => {
    expect(unsupportedFigures("This will save $12,000 and 35% of time within 2 months", source)).toEqual(
      expect.arrayContaining(["$12,000", "35%", "2 months"]),
    );
  });

  it("rejects malformed AI text: empty, placeholders, headings, HTML", () => {
    const problems = structuralProblems({ a: "", b: "Dear {{client_name}}, this proposal is long enough to pass length", c: "# Heading\nand enough text to pass the length check", d: "<script>alert(1)</script> padding padding padding" });
    expect(problems.map((p) => p.field).sort()).toEqual(["a", "b", "c", "d"]);
  });
});

describe("markdown rendering", () => {
  it("escapes HTML so AI or user text can't inject markup", () => {
    const html = markdownToHtml('<img src=x onerror="alert(1)"> **bold**');
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
    expect(html).toContain("<strong>bold</strong>");
  });
  it("renders lists and gap markers", () => {
    const html = markdownToHtml("- one\n- two\n\n1. first\n\n[[NEEDS INPUT: price]]");
    expect(html).toContain("<ul><li>one</li><li>two</li></ul>");
    expect(html).toContain("<ol><li>first</li></ol>");
    expect(html).toContain('<mark class="gap">NEEDS INPUT: price</mark>');
  });
});

describe("session cookie", () => {
  it("returns the signed-in email and rejects tampering or expiry", async () => {
    const v = await signSession("secret", "sam.lee@example.com", 1_000);
    expect(await verifySession("secret", v, 2_000)).toBe("sam.lee@example.com");
    expect(await verifySession("other", v, 2_000)).toBeNull();
    expect(await verifySession("secret", v.replace("sam", "boss"), 2_000)).toBeNull();
    expect(await verifySession("secret", v, 1_000 + 13 * 3600 * 1000)).toBeNull();
    expect(await verifySession("secret", undefined)).toBeNull();
  });
});

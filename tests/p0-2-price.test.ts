import { describe, expect, it } from "vitest";
import { validateIntake } from "@/lib/intake";
import { blockingIssues, buildDeterministicSections, makeSection } from "@/lib/sections";
import { pricingProblem } from "@/lib/money";
import { COMPLETE_SAMPLE } from "@/lib/samples";

describe("P0-2: a price that can't be right is blocked", () => {
  const bad = [
    "-$500 or $1,2,00 (client expects free)",
    "-$500",
    "$-500 fixed",
    "$1,2,00 fixed fee",
    "$10,000 or $12,000",
    "maybe $5,000, maybe $8,000",
    "$9,000 (our margin is 40%)",
    "$9,000, client expects a discount",
    "$4,000 - do not tell them we can go lower",
    "TBD after the call",
  ];
  it.each(bad)("blocks %s", (price) => {
    expect(pricingProblem(price)).not.toBeNull();
    expect(validateIntake({ ...COMPLETE_SAMPLE, estimated_pricing: price }).errors.estimated_pricing).toBeDefined();
  });

  const good = [
    "$14,500 fixed fee, paid 50% at kickoff",
    "$14,500 fixed fee, paid 50% at kickoff and 50% at handover",
    "₦3,500,000 fixed fee",
    "NGN 900 per seat per month",
    "$10,000 - $12,000 depending on integrations",
    "$5,000 setup plus $500 per month",
    "$2,000, payable by card or bank transfer",
    "€14.500,00",
    "Net-30. Total - $5,000",
  ];
  it.each(good)("accepts %s", (price) => expect(pricingProblem(price)).toBeNull());
});

describe("P0-2: the pricing section is the price field, nothing else", () => {
  const intake = validateIntake(COMPLETE_SAMPLE).intake;
  const run = (content: string) => blockingIssues({ intake, sections: [makeSection("pricing", content)] }).map((i) => i.message).join();
  it("blocks a pricing section that no longer matches the price field", () => {
    expect(run("The estimated cost for this engagement is:\n\n$1 only")).toMatch(/doesn't match/);
  });
  it("accepts the generated one", () => expect(run(buildDeterministicSections(intake).pricing)).toBe(""));
  it("blocks a bad price on an existing record", () => {
    const old = { ...intake, estimated_pricing: "-$500" };
    expect(blockingIssues({ intake: old, sections: [makeSection("pricing", buildDeterministicSections(old).pricing)] }).map((i) => i.message).join()).toMatch(/negative/);
  });
});

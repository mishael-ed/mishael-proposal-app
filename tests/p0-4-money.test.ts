import { describe, expect, it } from "vitest";
import { unsupportedFigures } from "@/lib/check-ai";
import { validateIntake } from "@/lib/intake";
import { COMPLETE_SAMPLE } from "@/lib/samples";

const intake = validateIntake({ ...COMPLETE_SAMPLE, client_needs_summary: "About 200 tickets a day, 60% are order status. 3 coordinators.", estimated_pricing: "$14,500 fixed fee", proposed_timeline: "6 weeks" }).intake;
const flags = (text: string, material: string | null = null) => unsupportedFigures(text, { intake, supporting_material: material });

describe("P0-4: money is detected however it is written", () => {
  it.each(["five thousand dollars", "5k", "NGN 900", "900 NGN", "12 per seat", "₦5,000", "$3,000", "USD 2,500", "a million naira", "twenty-five hundred pounds", "between 5,000 and 8,000 naira", "$10k-12k", "5 grand", "N250,000"])("flags %s", (amount) => {
    expect(flags(`The add-on costs ${amount} in total.`).length).toBeGreaterThan(0);
  });
  it("does not flag the agreed price, counts or percentages from the intake", () => {
    expect(flags("For $14,500 we handle your 200 tickets a day, 60% of them order status, within 6 weeks with 3 coordinators.")).toEqual([]);
    expect(flags("The fee is fourteen thousand five hundred dollars, or 14.5k.")).toEqual([]);
    expect(flags("Roughly 200 per day are handled.")).toEqual([]);
  });
  it("does not let a price in the notes, or a bare count, justify an amount", () => {
    expect(flags("This costs $9,800.", "Acme paid $9,800 last year").length).toBeGreaterThan(0);
    expect(flags("This costs $200.").length).toBeGreaterThan(0);
    expect(flags("This costs ₦14,500.").length).toBeGreaterThan(0);
  });
});

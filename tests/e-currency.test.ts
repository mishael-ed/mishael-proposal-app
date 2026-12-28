import { describe, expect, it } from "vitest";
import { pricingProblem } from "@/lib/money";
import { notesPriceQuestion } from "@/lib/checks";

describe("A12: the price says which currency it is in", () => {
  it.each(["14500 fixed fee", "5,000", "3k per month"])("asks for a currency: %s", (p) => expect(pricingProblem(p)).toMatch(/currency/i));
  it.each(["$5,000 or ₦7,500,000", "USD 2,000 plus £500", "$10,000 (NGN 15,000,000)"])("refuses two currencies: %s", (p) => expect(pricingProblem(p)).not.toBeNull());
  it.each(["$14,500 fixed fee", "USD 14,500", "14,500 dollars", "₦3,500,000", "N3,500,000", "KES 200,000", "GHS 5,000", "$2,000 USD"])("accepts %s", (p) => expect(pricingProblem(p)).toBeNull());
});

describe("B5: a different price in the notes is raised, never picked silently", () => {
  it("asks which is right", () => {
    expect(notesPriceQuestion("We mentioned $9,800 on the call.", "$14,500 fixed fee")).toMatch(/\$9,800.*\$14,500/);
  });
  it("says nothing when they agree, or there is nothing to compare", () => {
    expect(notesPriceQuestion("Agreed $14,500.", "$14,500 fixed fee")).toBeNull();
    expect(notesPriceQuestion("60% of 200 tickets.", "$14,500 fixed fee")).toBeNull();
    expect(notesPriceQuestion("We mentioned $9,800.", null)).toBeNull();
    expect(notesPriceQuestion(null, "$14,500")).toBeNull();
  });
});

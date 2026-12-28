import { describe, expect, it } from "vitest";
import { looksBinary, mergeFiles } from "@/lib/intake";
import { pdfSafe } from "@/lib/pdf-text";

describe("B9: a file in the wrong encoding", () => {
  it("is refused even with a few broken characters", () => expect(looksBinary("Caf\uFFFD order, na\uFFFDve plan")).toBe(true));
  it("accepts ordinary accented text", () => expect(looksBinary("Café order, Ọláwálé, ₦5,000")).toBe(false));
});

describe("B10: several files", () => {
  const a = { name: "a.txt", text: "They use spreadsheets." };
  const b = { name: "b.txt", text: "Two warehouses." };
  it("keeps the order and labels each", () => expect(mergeFiles("", [a, b]).material).toBe("--- a.txt ---\nThey use spreadsheets.\n\n--- b.txt ---\nTwo warehouses."));
  it("skips one that is already there, and says so", () => {
    const first = mergeFiles("", [a]).material;
    expect(mergeFiles(first, [a, b])).toMatchObject({ added: 1, duplicates: ["a.txt"] });
    expect(mergeFiles("", [a, { name: "copy.txt", text: a.text }])).toMatchObject({ added: 1, duplicates: ["copy.txt"] });
  });
});

describe("A14: characters the PDF font can't draw", () => {
  it("drops emoji and keeps names, currency signs and trademark marks", () => {
    expect(pdfSafe("Ship it 🚀 for Ọlá ₦5,000 ©®™ ✓")).toBe("Ship it for Ọlá ₦5,000 ©®™ ✓");
  });
});

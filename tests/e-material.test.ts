import { describe, expect, it } from "vitest";
import { appendMaterial } from "@/lib/material";

describe("adding information to an existing draft", () => {
  it("goes after what is there, dated, and keeps the old notes", () => {
    expect(appendMaterial("Old notes.", "They also want training.", "29 December").material).toBe("Old notes.\n\n--- Added 29 December ---\nThey also want training.");
    expect(appendMaterial(null, "First note.", "29 December").material).toBe("--- Added 29 December ---\nFirst note.");
  });
  it.each([["", /Nothing to add/], ["   ", /Nothing to add/], ["a\u0000b", /isn't readable/], ["x".repeat(40_001), /limit/]])("refuses %#", (text, why) => {
    expect(appendMaterial(null, text, "d").error).toMatch(why);
  });
  it("counts what is already there towards the limit", () => expect(appendMaterial("y".repeat(39_990), "a longer note", "d").error).toMatch(/limit/));
  it("doesn't save the same thing twice, but still lets it be applied", () => {
    expect(appendMaterial("--- Added d ---\nSame.", "Same.", "d")).toEqual({ material: "--- Added d ---\nSame.", added: "Same." });
  });
});

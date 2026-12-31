import { describe, expect, it } from "vitest";
import { notesPriceQuestion, notesTimelineQuestion } from "@/lib/checks";
import { questionField } from "@/lib/question-field";

describe("a question about the price or timeline offers to change it", () => {
  it("recognises the app's own questions", () => {
    expect(questionField(notesPriceQuestion("They could stretch to $12,000.", "$9,800 fixed fee")!)).toBe("estimated_pricing");
    expect(questionField(notesTimelineQuestion("They want it in 10 weeks.", "6 weeks")!)).toBe("proposed_timeline");
  });
  it("recognises the AI's wording", () => {
    expect(questionField("The notes mention $12,000. Which price is right?")).toBe("estimated_pricing");
    expect(questionField("Is there a hard deadline for go-live?")).toBe("proposed_timeline");
  });
  it("leaves other questions as notes", () => {
    expect(questionField("Where are customer codes held?")).toBeNull();
    expect(questionField("Should the weekly accuracy report continue after handover?")).toBeNull();
  });
});

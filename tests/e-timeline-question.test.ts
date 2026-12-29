import { describe, expect, it } from "vitest";
import { notesTimelineQuestion } from "@/lib/checks";

describe("a different length of time in the notes is asked about, not settled silently", () => {
  it("asks when the notes say another length of time", () => {
    expect(notesTimelineQuestion("They want it live in 4 weeks.", "6 weeks")).toMatch(/4 weeks.*6 weeks.*Which is right/);
  });
  it("says nothing when they agree, even in other units", () => {
    expect(notesTimelineQuestion("About 6 weeks.", "6 weeks")).toBeNull();
    expect(notesTimelineQuestion("Two phases, 1 month.", "30 days")).toBeNull();
  });
  it("says nothing without notes or without a timeline to compare", () => {
    expect(notesTimelineQuestion(null, "6 weeks")).toBeNull();
    expect(notesTimelineQuestion("4 weeks", "")).toBeNull();
    expect(notesTimelineQuestion("4 weeks", "Q1 2027")).toBeNull();
  });
});

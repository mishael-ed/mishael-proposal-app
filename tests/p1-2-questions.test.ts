import { describe, expect, it } from "vitest";
import { validateIntake } from "@/lib/intake";
import { blockingIssues } from "@/lib/sections";
import { COMPLETE_SAMPLE } from "@/lib/samples";

const intake = validateIntake(COMPLETE_SAMPLE).intake;
const q = "Scope and deliverables disagree on training. Which is right?";
const issues = (question_answers?: object) => blockingIssues({ intake, sections: [], open_questions: [q], question_answers: question_answers as never }).map((i) => i.message).join();

describe("P1-2: open questions are answered or dismissed before submitting", () => {
  it("blocks while one is open", () => expect(issues()).toMatch(/1 open question/));
  it("clears once it has an answer", () => expect(issues({ [q]: { action: "resolved", reason: "Training is included", by: "Sam", at: "2026-12-28T00:00:00Z" } })).toBe(""));
});

import { describe, expect, it } from "vitest";
import { suggestEmail } from "@/lib/email-hint";
import { validateIntake } from "@/lib/intake";
import { blockingIssues } from "@/lib/sections";
import { COMPLETE_SAMPLE } from "@/lib/samples";

describe("P1-4: a likely typo is queried, not rejected", () => {
  it.each([["zed@example.con", "zed@example.com"], ["a@gmial.com", "a@gmail.com"], ["a@acme.cmo", "a@acme.com"], ["a@yahooo.com", "a@yahoo.com"]])("suggests a fix for %s", (typed, fixed) => {
    expect(suggestEmail(typed)).toBe(fixed);
    expect(validateIntake({ ...COMPLETE_SAMPLE, client_email: typed }).errors.client_email).toBeUndefined();
  });
  it.each(["a@acme.co", "o'brien+tag@sub.example.ng", "a@company.africa", "a@gmail.com", "x@conn.io"])("says nothing about %s", (e) => expect(suggestEmail(e)).toBeNull());
  it("needs a confirmation before submitting, which covers only that address", () => {
    const intake = { ...validateIntake(COMPLETE_SAMPLE).intake, client_email: "zed@example.con" };
    const issues = (confirmed_email?: string) => blockingIssues({ intake, sections: [], confirmed_email }).map((i) => i.message).join();
    expect(issues()).toMatch(/example\.com/);
    expect(issues("zed@example.con")).toBe("");
    expect(issues("other@example.con")).toMatch(/example\.com/);
  });
});

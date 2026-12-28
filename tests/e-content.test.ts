import { describe, expect, it } from "vitest";
import { claimWarnings, staleNames } from "@/lib/checks";

describe("C9: a corrected client name", () => {
  const stale = (text: string, former: string[], current: string) => staleNames(text, former, current);
  it("finds the old name and the old first name", () => {
    expect(stale("Thank you, Amara. We spoke with Amara Okafor.", ["Amara Okafor"], "Ngozi Eze")).toEqual(["Amara Okafor", "Amara"]);
    expect(stale("Dear Amara, thank you.", ["Amara Okafor"], "Ngozi Eze")).toEqual(["Amara"]);
  });
  it("is quiet once it's gone, or when the part is still right", () => {
    expect(stale("Dear Ngozi, thank you.", ["Amara Okafor"], "Ngozi Eze")).toEqual([]);
    expect(stale("Dear Amara Okafor, thank you.", ["Amara Okafo"], "Amara Okafor")).toEqual([]);
    expect(stale("Amaranth is a crop.", ["Amara"], "Ngozi")).toEqual([]);
    expect(stale("Dr Bello will attend.", ["Dr Bello"], "Ngozi Eze")).toEqual(["Dr Bello"]);
  });
});

describe("D13: claims about ourselves that the intake doesn't support", () => {
  it.each(["We are ISO 27001 certified.", "Our previous clients saw results.", "We have worked with many logistics firms.", "Our award-winning team", "with 10 years of experience", "Our accredited engineers", "We have a proven track record."])(
    "flags %s",
    (text) => expect(claimWarnings(text, "Automate order entry.").length).toBeGreaterThan(0),
  );
  it("allows what the salesperson supplied, and ordinary prose", () => {
    expect(claimWarnings("You need to stay ISO 27001 certified.", "Client is ISO 27001 certified and must stay so.")).toEqual([]);
    expect(claimWarnings("We will work with your team to deliver a client portal.", "")).toEqual([]);
  });
});

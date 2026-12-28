import { describe, expect, it } from "vitest";
import { parseTranscript, verifyCandidates } from "@/lib/transcript";

const VTT = `WEBVTT

1
00:00:05.000 --> 00:00:09.000
<v Sam>Thanks Amara, tell me about Brightpath Logistics.

2
00:00:10.000 --> 00:00:18.000
<v Amara>Dispatch re-types about 200 orders a day by hand.

00:00:20.000 --> 00:00:25.000
<v Sam>We can do it for $14,500 fixed fee, in 6 weeks.
`;

describe("reading a transcript", () => {
  it("numbers the spoken lines of a .vtt and keeps speaker and time", () => {
    const r = parseTranscript(VTT);
    expect(r.error).toBeUndefined();
    expect(r.lines!.map((l) => [l.n, l.at, l.text])).toEqual([
      [1, "00:00:05", "Sam: Thanks Amara, tell me about Brightpath Logistics."],
      [2, "00:00:10", "Amara: Dispatch re-types about 200 orders a day by hand."],
      [3, "00:00:20", "Sam: We can do it for $14,500 fixed fee, in 6 weeks."],
    ]);
  });
  it.each([["", /empty/], ["a\u0000b", /text file/], ["\uFFFD".repeat(40), /text file/], ["x".repeat(60_001), /limit/]])("refuses %#", (raw, why) => {
    expect(parseTranscript(raw).error).toMatch(why);
  });
});

describe("only what was really said is offered", () => {
  const lines = parseTranscript(VTT).lines!;
  const run = (field: string, value: string, line: number, quote: string) => verifyCandidates(lines, [{ field, value, sources: [{ line, quote }] }]);

  it("keeps a value with its source line", () => {
    const r = run("company_name", "Brightpath Logistics", 1, "about Brightpath Logistics");
    expect(r.suggestions[0]).toMatchObject({ field: "company_name", value: "Brightpath Logistics", needsConfirm: false, sources: [{ n: 1 }] });
  });
  it("drops an invented quote, a name that isn't there and an invented number", () => {
    expect(run("company_name", "Brightpath Logistics", 1, "we are Acme Ltd").suggestions).toEqual([]);
    expect(run("client_email", "amara@brightpath.com", 2, "Dispatch re-types").suggestions).toEqual([]);
    expect(run("client_needs_summary", "They lose 35% of orders.", 2, "re-types about 200 orders").suggestions).toEqual([]);
  });
  it("copies price and timeline from the words spoken, never from the AI, and asks for confirmation", () => {
    const r = run("estimated_pricing", "$99,000", 3, "$14,500 fixed fee");
    expect(r.suggestions[0]).toMatchObject({ value: "$14,500 fixed fee", needsConfirm: true });
    expect(run("proposed_timeline", "3 weeks", 3, "6 weeks").suggestions[0]).toMatchObject({ value: "6 weeks", needsConfirm: true });
    expect(run("proposed_timeline", "6 weeks", 3, "in 6 weeks").suggestions[0]).toMatchObject({ value: "6 weeks" });
  });
  it("never fills the salesperson or unknown fields", () => {
    expect(run("salesperson_name", "Sam", 1, "Thanks Amara").suggestions).toEqual([]);
    expect(run("discount", "10", 1, "Thanks Amara").suggestions).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { validateIntake } from "@/lib/intake";
import { COMPLETE_SAMPLE } from "@/lib/samples";
import { contentHash } from "@/lib/server/hash";

describe("the approval fingerprint covers what is sent and to whom", () => {
  const intake = validateIntake(COMPLETE_SAMPLE).intake;
  const hash = (over: object) => contentHash({ intake: { ...intake, ...over }, sections: [] });
  it("changes when the recipient changes", () => expect(hash({ client_email: "someone.else@example.com" })).not.toBe(hash({})));
  it("changes when the client name changes", () => expect(hash({ client_name: "Someone Else" })).not.toBe(hash({})));
  it("is stable for the same content", () => expect(hash({})).toBe(hash({})));
});

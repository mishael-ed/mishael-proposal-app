import { describe, expect, it } from "vitest";
import { validateIntake } from "@/lib/intake";
import { renderClientEmail } from "@/lib/email-template";
import { COMPLETE_SAMPLE } from "@/lib/samples";

const run = (over: object, material?: string) => validateIntake({ ...COMPLETE_SAMPLE, ...over }, material);

describe("input edges", () => {
  it("rejects whitespace-only required fields", () => {
    expect(run({ project_scope: " \n\t \u00a0" }).errors.project_scope).toBeDefined();
  });
  it("keeps the part before @ exactly, and +tags; only the domain is lowercased", () => {
    expect(run({ client_email: "Amara.Okafor+Proposals@Example.COM" }).intake.client_email).toBe("Amara.Okafor+Proposals@example.com");
  });
  it("refuses a binary file or a badly encoded one pasted as notes", () => {
    expect(run({}, "PK\u0003\u0004\u0000\u0000 binary").errors.supporting_material).toMatch(/text/);
    expect(run({}, "caf\uFFFD ".repeat(40)).errors.supporting_material).toMatch(/text/);
    expect(run({}, "Ordinary notes with ₦ and Ọlá.").errors.supporting_material).toBeUndefined();
  });
  it("limits names and addresses to lengths that fit", () => {
    expect(run({ company_name: "x".repeat(201) }).errors.company_name).toMatch(/limit/);
    expect(run({ client_email: `${"a".repeat(250)}@example.com` }).errors.client_email).toBeDefined();
  });
  it("can't be used to add email headers", () => {
    const { intake } = run({ company_name: "Acme\r\nBcc: thief@example.com" });
    expect(renderClientEmail(intake, "https://x.example", true).subject).not.toMatch(/[\r\n]/);
  });
});

import { describe, expect, it } from "vitest";
import { validateIntake } from "@/lib/intake";
import { blockingIssues } from "@/lib/sections";
import { COMPLETE_SAMPLE } from "@/lib/samples";

const run = (over: object) => validateIntake({ ...COMPLETE_SAMPLE, ...over });

describe("P1-5: names carry no markup", () => {
  it.each(["<b>Acme</b>", "EDGE TEST <img src=x onerror=alert(1)>", "Acme <script>", "</p>Acme"])("rejects %s", (company_name) => {
    expect(run({ company_name }).errors.company_name).toBeDefined();
  });
  it.each(["O'Brien & Sons", "Adébáyọ̀ Ọláwálé Ltd", "Cher", "Smith <3 Co", "A > B Logistics", "x".repeat(150)])("accepts %s", (company_name) => {
    expect(run({ company_name }).errors.company_name).toBeUndefined();
  });
  it("turns line breaks in a name into spaces, so they can't reach the email subject", () => {
    expect(run({ company_name: "Acme\nBcc: x@example.com" }).intake.company_name).toBe("Acme Bcc: x@example.com");
  });
  it("blocks an existing record that already has markup", () => {
    const intake = { ...run({}).intake, client_name: "<i>Amara</i>" };
    expect(blockingIssues({ intake, sections: [] }).map((i) => i.message).join()).toMatch(/Client name/);
  });
});

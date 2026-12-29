import { describe, expect, it } from "vitest";
import { validateIntake } from "@/lib/intake";
import { COMPLETE_SAMPLE } from "@/lib/samples";

const run = (over: object) => validateIntake({ ...COMPLETE_SAMPLE, ...over }).errors;

describe("nonsense is refused before any AI call", () => {
  it.each(["qwe", "jkl", "asdf", "asdfgh asdfgh asdfgh", "sdkfj hsdkf jhsdk", "aaaa bbbb cccc", "test test test", "12345 67890", "!!! ??? ...", "lkjh poiu mnbv"])(
    "rejects %s as the needs summary and as the scope",
    (junk) => {
      expect(run({ client_needs_summary: junk }).client_needs_summary).toBeDefined();
      expect(run({ project_scope: junk }).project_scope).toBeDefined();
    },
  );

  it.each([
    "Automate payroll approvals",
    "Hire 2 backend engineers",
    "They need HR and CRM help",
    "We were asked to fix power reporting",
    "Ìfẹ́ wants faster order entry",
    "Нужна автоматизация заказов клиентов",
    "我们需要自动处理客户订单和每日报告",
  ])("accepts %s", (text) => {
    expect(run({ client_needs_summary: text }).client_needs_summary).toBeUndefined();
  });

  it("refuses mashing in these boxes but allows short real answers, and a blank is the 'required' error instead", () => {
    expect(run({ goals_and_objectives: "zxc" }).goals_and_objectives).toBeDefined();
    expect(run({ recommended_services: "fghj" }).recommended_services).toBeDefined();
    for (const ok of ["SEO", "HR", "Training"]) expect(run({ recommended_services: ok }).recommended_services).toBeUndefined();
    for (const blank of ["", null]) expect(run({ recommended_services: blank }).recommended_services).toMatch(/required/);
  });

  it("leaves names alone", () => {
    for (const company_name of ["IBM", "Xq", "KPMG", "Qwest"]) expect(run({ company_name }).company_name).toBeUndefined();
  });
});

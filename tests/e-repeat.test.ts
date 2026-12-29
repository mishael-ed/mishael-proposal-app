import { describe, expect, it } from "vitest";
import { sentBefore } from "@/lib/repeat";

const work = { client_needs_summary: "Orders are typed twice", project_scope: "One order intake tool", recommended_services: "Automation" };
const other = { ...work, client_needs_summary: "A new website", project_scope: "Five pages" };
const sent = (id: string, company: string, to: string, at: string, asked = work, revision_of?: string) => ({ id, revision_of, status: "sent" as const, intake: { company_name: company, client_email: to, ...asked }, delivery: { to, delivered_at: at } });
const mine = { id: "new", intake: { company_name: "Kola Foods", client_email: "amara@kola.com", ...work } };

describe("warning before sending the same proposal again", () => {
  it("finds the same request sent to the same email or company, newest first", () => {
    const rows = [sent("a", "Other Ltd", "AMARA@kola.com", "2026-12-20T10:00:00Z"), sent("b", " kola  foods ", "boss@kola.com", "2026-12-27T10:00:00Z")];
    expect(sentBefore(rows, mine).map((r) => r.id)).toEqual(["b", "a"]);
  });
  it("says nothing about different work for the same client", () => {
    expect(sentBefore([sent("a", "Kola Foods", "amara@kola.com", "d", other)], mine)).toEqual([]);
  });
  it("follows new versions, even after the wording of the request changes", () => {
    const rows = [sent("v1", "Kola Foods", "amara@kola.com", "d", other), { ...sent("v2", "Kola Foods", "amara@kola.com", "d", other, "v1"), status: "draft" as const }];
    expect(sentBefore(rows, { ...mine, id: "v3", revision_of: "v2" }).map((r) => r.id)).toEqual(["v1"]);
  });
  it("ignores other clients, unsent ones and itself", () => {
    const rows = [sent("a", "Zenith", "x@zenith.com", "d"), { ...sent("b", "Kola Foods", "amara@kola.com", "d"), status: "draft" as const }, sent("new", "Kola Foods", "amara@kola.com", "d")];
    expect(sentBefore(rows, mine)).toEqual([]);
  });
});

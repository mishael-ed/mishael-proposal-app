import { describe, expect, it } from "vitest";
import { sentBefore } from "@/lib/repeat";

const sent = (id: string, company: string, to: string, at: string) => ({ id, status: "sent" as const, intake: { company_name: company, client_email: to }, delivery: { to, delivered_at: at } });
const mine = { id: "new", intake: { company_name: "Kola Foods", client_email: "amara@kola.com" } };

describe("warning before sending a client another proposal", () => {
  it("finds the same email or the same company, newest first", () => {
    const rows = [sent("a", "Other Ltd", "AMARA@kola.com", "2026-12-20T10:00:00Z"), sent("b", " kola  foods ", "boss@kola.com", "2026-12-27T10:00:00Z")];
    expect(sentBefore(rows, mine).map((r) => r.id)).toEqual(["b", "a"]);
  });
  it("ignores other clients, unsent ones and itself", () => {
    const rows = [sent("a", "Zenith", "x@zenith.com", "2026-12-20T10:00:00Z"), { ...sent("b", "Kola Foods", "amara@kola.com", "d"), status: "draft" as const }, sent("new", "Kola Foods", "amara@kola.com", "d")];
    expect(sentBefore(rows, mine)).toEqual([]);
  });
});

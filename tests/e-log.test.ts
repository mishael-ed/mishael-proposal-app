import { describe, expect, it } from "vitest";
import { filterRows, matchesSearch, statusCounts, waitingDays } from "@/lib/log";

const p = { status: "pending_approval" as const, updated_at: "2026-12-20T10:00:00Z", intake: { company_name: "Kola Foods", client_name: "Amara", client_email: "amara@kola.com", salesperson_name: "Sam" } };

describe("G10: searching the log", () => {
  it.each(["", "kola", "AMARA", "sam", "awaiting approval", "kola amara"])("finds by %s", (q) => expect(matchesSearch(p, q)).toBe(true));
  it("leaves out what doesn't match", () => expect(matchesSearch(p, "zenith")).toBe(false));
});

describe("E12: proposals nobody has approved", () => {
  const now = Date.parse("2026-12-23T12:00:00Z");
  it("counts whole days waiting", () => expect(waitingDays(p, now)).toBe(3));
  it("is only for ones awaiting approval", () => expect(waitingDays({ ...p, status: "draft" }, now)).toBeNull());
  it("says nothing on the first day", () => expect(waitingDays(p, Date.parse("2026-12-20T20:00:00Z"))).toBeNull());
});

describe("filtering the log by status", () => {
  const rows = [p, { ...p, status: "draft" as const }, { ...p, status: "draft" as const, intake: { company_name: "Zenith" } }, { ...p, status: "sent" as const }];
  it("counts only the statuses there are, in workflow order", () => {
    expect(statusCounts(rows)).toEqual([["draft", 2], ["pending_approval", 1], ["sent", 1]]);
  });
  it("shows one status, or everything", () => {
    expect(filterRows(rows, null, "")).toHaveLength(4);
    expect(filterRows(rows, "draft", "")).toHaveLength(2);
  });
  it("works together with the search box", () => expect(filterRows(rows, "draft", "zenith")).toHaveLength(1));
});

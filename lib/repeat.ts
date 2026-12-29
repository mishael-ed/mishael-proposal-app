// Has this client been sent something already? Pure.
import type { Intake, ProposalStatus } from "./types";

type Row = { id: string; status: ProposalStatus; intake: Partial<Intake>; delivery: { to: string; delivered_at: string } | null };

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/\s+/g, " ").trim();

/** Other proposals already delivered to the same email address or company, newest first. */
export function sentBefore<T extends Row>(all: T[], p: { id: string; intake: Partial<Intake> }): T[] {
  const email = norm(p.intake.client_email);
  const company = norm(p.intake.company_name);
  return all
    .filter((o) => o.id !== p.id && (o.status === "sent" || o.status === "exported") && o.delivery)
    .filter((o) => (email && norm(o.delivery!.to) === email) || (company && norm(o.intake.company_name) === company))
    .sort((a, b) => b.delivery!.delivered_at.localeCompare(a.delivery!.delivered_at));
}

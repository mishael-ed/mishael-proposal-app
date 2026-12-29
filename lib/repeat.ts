// Has this same proposal already gone to this client? Pure.
import type { Intake, ProposalStatus } from "./types";

type Row = { id: string; revision_of?: string; status: ProposalStatus; intake: Partial<Intake>; delivery: { to: string; delivered_at: string } | null };

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/\s+/g, " ").trim();

/** What the client asked for. Two proposals answering the same request are the same proposal. */
const request = (i: Partial<Intake>) => {
  const parts = [i.client_needs_summary, i.project_scope, i.recommended_services].map(norm);
  return parts[0] && parts[1] ? parts.join("\n") : null;
};

/**
 * Earlier deliveries of this proposal to the same email address or company, newest first.
 * "This proposal" means an earlier version of it, or another one written for the same request.
 * A different piece of work for the same client doesn't count.
 */
export function sentBefore<T extends Row>(all: T[], p: { id: string; revision_of?: string; intake: Partial<Intake> }): T[] {
  const byId = new Map(all.map((o) => [o.id, o]));
  const first = (o: { id: string; revision_of?: string }) => {
    let { id, revision_of } = o;
    const seen = new Set([id]);
    while (revision_of && !seen.has(revision_of)) {
      seen.add(revision_of);
      id = revision_of;
      revision_of = byId.get(id)?.revision_of;
    }
    return id;
  };
  const mine = first(p);
  const asked = request(p.intake);
  const email = norm(p.intake.client_email);
  const company = norm(p.intake.company_name);
  return all
    .filter((o) => o.id !== p.id && (o.status === "sent" || o.status === "exported") && o.delivery)
    .filter((o) => (email && norm(o.delivery!.to) === email) || (company && norm(o.intake.company_name) === company))
    .filter((o) => first(o) === mine || (asked !== null && request(o.intake) === asked))
    .sort((a, b) => b.delivery!.delivered_at.localeCompare(a.delivery!.delivered_at));
}

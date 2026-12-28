// What the proposal log works out for each row. Pure.
import { STATUS_LABEL } from "./client";
import type { Intake, ProposalStatus } from "./types";

type Row = { status: ProposalStatus; updated_at: string; intake: Partial<Intake> };

/** Every word typed must appear somewhere in the row. */
export function matchesSearch(p: Row, query: string): boolean {
  const i = p.intake;
  const text = [i.company_name, i.client_name, i.client_email, i.salesperson_name, STATUS_LABEL[p.status].label].join(" ").toLowerCase();
  return query.toLowerCase().split(/\s+/).every((word) => text.includes(word));
}

/** Days a proposal has sat waiting for approval, or null if under a day or not waiting. */
export function waitingDays(p: Row, now = Date.now()): number | null {
  if (p.status !== "pending_approval") return null;
  const days = Math.floor((now - Date.parse(p.updated_at)) / 86_400_000);
  return days >= 1 ? days : null;
}

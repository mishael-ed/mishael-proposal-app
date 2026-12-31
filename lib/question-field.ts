import { findMoney } from "./money";

export type TermsField = "estimated_pricing" | "proposed_timeline";

/** Which field a question is about, so answering it can change that field. Null for everything else. */
export function questionField(question: string): TermsField | null {
  if (/\btimeline\b|\bdeadline\b|\b\d+\s*(?:days?|weeks?|months?)\b/i.test(question) && !findMoney(question).length) return "proposed_timeline";
  if (/\bprice\b|\bpricing\b|\bfee\b|\bbudget\b/i.test(question) || findMoney(question).length) return "estimated_pricing";
  return null;
}

// Reading a call transcript, and refusing anything the AI "found" that isn't in it. Pure.
import { unsupportedFigures } from "./check-ai";
import { isValidEmail, parseCallDate } from "./intake";
import { findMoney, pricingProblem } from "./money";
import { INTAKE_KEYS, type IntakeKey } from "./types";

export const MAX_TRANSCRIPT_CHARS = 60_000;

export interface Line {
  n: number;
  at: string | null;
  text: string;
}

export function parseTranscript(raw: unknown): { lines?: Line[]; error?: string } {
  if (typeof raw !== "string" || !raw.trim()) return { error: "The transcript is empty." };
  if (raw.length > MAX_TRANSCRIPT_CHARS) {
    return { error: `The transcript is ${raw.length.toLocaleString()} characters; the limit is ${MAX_TRANSCRIPT_CHARS.toLocaleString()}. Cut it to the relevant part.` };
  }
  const garbled = raw.match(/\uFFFD/g)?.length ?? 0;
  if (raw.includes("\u0000") || garbled > 20) return { error: "That doesn't look like a text file. Use a .txt or .vtt transcript saved as UTF-8." };

  const rows = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n").map((r) => r.trim());
  const vtt = rows[0]?.startsWith("WEBVTT");
  const lines: Line[] = [];
  let at: string | null = null;
  let skip = false;
  rows.forEach((row, i) => {
    if (!row) return void (skip = false);
    if (vtt) {
      const timing = /^(\d{1,2}:)?(\d{2}:\d{2})\.\d{3}\s+-->/.exec(row);
      if (timing) return void (at = `${(timing[1] ?? "00:").padStart(3, "0")}${timing[2]}`);
      if (i === 0 || skip || /^(NOTE|STYLE|REGION)\b/.test(row)) return void (skip = i !== 0);
      if (rows[i + 1]?.includes("-->")) return; // cue number or name
    }
    const text = row.replace(/<v(?:\.[^\s>]+)?\s+([^>]+)>/g, "$1: ").replace(/<[^>]*>/g, "").trim();
    if (text) lines.push({ n: lines.length + 1, at, text });
  });
  return lines.length ? { lines } : { error: "No spoken lines were found in that file." };
}

export interface Candidate {
  field: string;
  value: string;
  sources: { line: number; quote: string }[];
}

export interface Suggestion {
  field: IntakeKey;
  value: string;
  sources: Line[];
  /** Price and timeline are only used once a person says so. */
  needsConfirm: boolean;
  note?: string;
}

const flat = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();
const VERBATIM: IntakeKey[] = ["client_name", "client_email", "company_name"];

/** Keeps only candidates that can be traced to the words spoken. What fails is left blank. */
export function verifyCandidates(lines: Line[], candidates: Candidate[]) {
  const suggestions: Suggestion[] = [];
  const rejected: { field: string; reason: string }[] = [];
  const everything = lines.map((l) => l.text).join("\n");

  for (const c of candidates) {
    const drop = (reason: string) => void rejected.push({ field: c.field, reason });
    const field = c.field as IntakeKey;
    if (!INTAKE_KEYS.includes(field) || field === "salesperson_name") {
      drop("not a field that can be filled from a call");
      continue;
    }
    // The quote has to be real. A wrong line number is corrected; a made-up quote is not.
    const found = c.sources.flatMap((s) => {
      const quote = flat(s.quote);
      if (quote.length < 3) return [];
      const line = lines.find((l) => l.n === s.line && flat(l.text).includes(quote)) ?? lines.find((l) => flat(l.text).includes(quote));
      return line ? [{ line, quote: s.quote.trim() }] : [];
    });
    if (!found.length || suggestions.some((s) => s.field === field)) {
      drop("no matching line in the transcript");
      continue;
    }
    let value = c.value.trim();
    let note: string | undefined;
    const needsConfirm = field === "estimated_pricing" || field === "proposed_timeline";
    if (needsConfirm) {
      // The words actually spoken, never the model's version of them.
      const { line, quote } = found[0];
      const start = line.text.toLowerCase().indexOf(quote.toLowerCase());
      value = start >= 0 ? line.text.slice(start, start + quote.length) : quote;
      // The proposal already says "completed within".
      if (field === "proposed_timeline") value = value.replace(/^(in|within)\s+/i, "");
      if (field === "estimated_pricing") {
        const problem = pricingProblem(value);
        if (problem) {
          drop(problem);
          continue;
        }
        const amounts = new Set(findMoney(everything).flatMap((m) => m.values));
        if (amounts.size > 1) note = "Other amounts are mentioned in this call. Check this is the agreed one.";
      }
    } else if (VERBATIM.includes(field)) {
      if (!found.some((f) => flat(f.line.text).includes(flat(value)))) {
        drop("the exact wording isn't in the line quoted");
        continue;
      }
      if (field === "client_email" && !isValidEmail(value)) {
        drop("not an email address");
        continue;
      }
    } else if (field === "date_of_call") {
      const day = String(Number(value.slice(8)));
      if (!parseCallDate(value) || !found.some((f) => new RegExp(`(^|\\D)0?${day}(\\D|$)`).test(f.line.text))) {
        drop("the date isn't stated in the line quoted");
        continue;
      }
    } else if (unsupportedFigures(value, everything).length) {
      drop("it contains a figure that wasn't said");
      continue;
    }
    if (!value) {
      drop("empty");
      continue;
    }
    suggestions.push({ field, value, sources: found.map((f) => f.line), needsConfirm, note });
  }
  return { suggestions, rejected };
}

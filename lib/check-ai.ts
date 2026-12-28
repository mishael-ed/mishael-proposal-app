import { MAX_SECTION_CHARS } from "./limits";
import { findMoney, toNumber, type MoneyMention } from "./money";
import type { Intake } from "./types";
// Checks on AI-written and hand-typed text. Pure.
//
// Known limit: passing these checks does not prove the prose is right. It only proves the
// figures it contains can be found in what the salesperson supplied. A sentence can misuse a
// real figure, or say something false without any figure at all. That is why a human approves.

/** Figures other than money, which has its own, stricter rule. */
const FIGURE_PATTERNS: RegExp[] = [
  /\b\d+(?:\.\d+)?\s?%/g, // percentages
  /\b\d+(?:\.\d+)?\s?(?:-|to|–)?\s?\d*\s?(?:business\s)?(?:hours?|days?|weeks?|months?|years?|sprints?)\b/gi, // durations
  /\b\d+(?:\.\d+)?x\b/gi, // multipliers like "3x"
];

const WORD_NUMBERS: Record<string, string> = {
  one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8",
  nine: "9", ten: "10", eleven: "11", twelve: "12",
};

function normaliseForMatch(s: string): string {
  return s
    .toLowerCase()
    .replace(/[–—]/g, "-")
    .replace(/(\d),(?=\d{3}\b)/g, "$1") // 12,000 -> 12000
    .replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/g, (w) => WORD_NUMBERS[w])
    .replace(/\s+/g, " ");
}

/** Numbers inside a figure, e.g. "6-8 weeks" -> ["6", "8"]. */
function numbersIn(s: string): string[] {
  return (normaliseForMatch(s).match(/\d+(?:\.\d+)?/g) ?? []).map((n) => n.replace(/\.0+$/, ""));
}

export function extractFigures(text: string): string[] {
  const found = new Set<string>(findMoney(text).map((m) => m.raw));
  for (const re of FIGURE_PATTERNS) for (const m of text.matchAll(re)) found.add(m[0].trim());
  return [...found];
}

export type FigureSource = string | { intake: Intake; supporting_material: string | null };

/**
 * Flags figures the salesperson didn't supply.
 *
 * Money is strict: it must equal an amount in the intake, in the same currency. A count that
 * happens to share the number, or an amount in the supporting notes (often another client's
 * price), doesn't justify it.
 *
 * Percentages and durations are looser: the number must appear somewhere in the intake or
 * notes, so "8 weeks" is supported by "about eight weeks".
 */
export function unsupportedFigures(text: string, source: FigureSource): string[] {
  const intakeText = typeof source === "string" ? source : Object.values(source.intake).filter(Boolean).join("\n");
  const allText = typeof source === "string" ? source : `${intakeText}\n${source.supporting_material ?? ""}`;
  const agreed = findMoney(intakeText);
  // The price field may be typed without a currency sign ("14500 fixed").
  const price = typeof source === "string" ? "" : (source.intake.estimated_pricing ?? "");
  const priceNumbers = (price.match(/\d[\d,]*(\.\d+)?/g) ?? []).map((n) => toNumber(n));
  const counted = new Set(numbersIn(intakeText).map(Number));
  const isAgreed = (value: number, currency: MoneyMention["currency"]) =>
    agreed.some((a) => a.values.includes(value) && (!currency || !a.currency || a.currency === currency)) ||
    (priceNumbers.includes(value) && !agreed.length);

  const out = findMoney(text)
    .filter((m) => !m.values.every((v) => isAgreed(v, m.currency) || (m.kind === "short" && counted.has(v))))
    .map((m) => m.raw);

  const srcNums = new Set(numbersIn(allText));
  for (const re of FIGURE_PATTERNS) {
    for (const m of text.matchAll(re)) {
      if (numbersIn(m[0]).some((n) => !srcNums.has(n))) out.push(m[0].trim());
    }
  }
  return [...new Set(out)];
}

export interface AiTextProblem {
  field: string;
  problem: string;
}

/** Structural checks that make AI output unusable (rejected, not shown). */
export function structuralProblems(fields: Record<string, string>, minChars = 40): AiTextProblem[] {
  const problems: AiTextProblem[] = [];
  for (const [field, value] of Object.entries(fields)) {
    const v = (value ?? "").trim();
    if (v.length < minChars) problems.push({ field, problem: `too short (${v.length} chars)` });
    if (v.length > MAX_SECTION_CHARS) problems.push({ field, problem: `too long (${v.length} chars)` });
    if (/\{\{[^}]*\}\}/.test(v)) problems.push({ field, problem: "contains an unfilled {{placeholder}}" });
    if (/^#{1,2}\s/m.test(v)) problems.push({ field, problem: "contains a top-level heading; sections are titled by the template" });
    if (/<\s*(script|iframe|style)\b/i.test(v)) problems.push({ field, problem: "contains HTML" });
  }
  return problems;
}

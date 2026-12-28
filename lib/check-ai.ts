// Checks on AI-written text before it is stored or shown. Pure.
//
// Known limit: passing these checks does not prove the prose is right. It only proves the
// figures it contains can be found in what the salesperson supplied. A sentence can misuse a
// real figure, or say something false without any figure at all. That is why a human approves.

const FIGURE_PATTERNS: RegExp[] = [
  /[$£€₦]\s?\d[\d,]*(?:\.\d+)?\s?(?:k|m|bn|million|billion|thousand)?\b/gi, // money with a symbol
  /\b\d[\d,]*(?:\.\d+)?\s?(?:usd|gbp|eur|ngn|dollars|pounds|naira)\b/gi, // money with a code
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
  const found = new Set<string>();
  for (const re of FIGURE_PATTERNS) for (const m of text.matchAll(re)) found.add(m[0].trim());
  return [...found];
}

/**
 * Flags figures in AI text whose numbers do not appear anywhere in the source (intake +
 * supporting material). Matching is on the numbers, so "8 weeks" is supported by
 * "about eight weeks" but "$12,000" is not supported by "$10,000".
 */
export function unsupportedFigures(aiText: string, source: string): string[] {
  const srcNums = new Set(numbersIn(source));
  const out: string[] = [];
  for (const fig of extractFigures(aiText)) {
    const nums = numbersIn(fig);
    if (nums.length && nums.some((n) => !srcNums.has(n))) out.push(fig);
  }
  return out;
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
    if (/\{\{[^}]*\}\}/.test(v)) problems.push({ field, problem: "contains an unfilled {{placeholder}}" });
    if (/^#{1,2}\s/m.test(v)) problems.push({ field, problem: "contains a top-level heading; sections are titled by the template" });
    if (/<\s*(script|iframe|style)\b/i.test(v)) problems.push({ field, problem: "contains HTML" });
  }
  return problems;
}

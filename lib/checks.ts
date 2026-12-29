// Rules applied to the words the client will read, however they got there (AI, hand edit or
// intake). Pure, so the server and the screen reach the same answer.
import { unsupportedFigures } from "./check-ai";
import { findMoney } from "./money";
import type { Proposal, Section, SectionKey } from "./types";

/** Fewest words a section can have and still say something. Price and timeline are checked as fields. */
const MIN_WORDS: Partial<Record<SectionKey, number>> = {
  introduction: 12,
  project_scope: 8,
  recommended_approach: 8,
  deliverables: 5,
  next_steps: 6,
};

const LEFTOVER = /\b(tbd|tbc|xxx+|todo|lorem ipsum)\b|needs[\s_-]*input/i;
const GAP_MARKER = /\[\[NEEDS INPUT:[^\]]*\]\]/g;

const PROMISE =
  /\b(guarantee\w*|warrant(y|ies|ed)|refund\w*|money[\s-]?back|complimentary|unlimited|penalt(y|ies)|liquidated damages|we promise|risk[\s-]free|lifetime|no (extra |additional )?(cost|charge|fee)s?|free of charge)\b|(?<!feel |-)\bfree\b(?!\s?up\b|\s+(your|their|the)\b|\s+(time|from)\b)/gi;

/** Review: wording that commits the company to something. */
export function promiseWarnings(text: string): string[] {
  const words = new Set([...text.matchAll(PROMISE)].map((m) => m[0].toLowerCase()));
  return [...words].map((w) => `"${w}" reads as a promise. Confirm the company has agreed to it.`);
}

const CLAIMS =
  /\b(certified|certifications?|accredit\w+|ISO[\s-]?\d{4,5}|award[\s-]winning|(?:our|past|previous|other) (?:clients|customers)|we(?:'ve| have)(?: successfully)? (?:helped|worked with|delivered|built)|track record|years of experience)\b/gi;

/** Review: something said about us that nobody gave the AI, such as a certificate or past clients. */
export function claimWarnings(text: string, intake: string): string[] {
  const known = intake.toLowerCase();
  const claims = new Set([...text.matchAll(CLAIMS)].map((m) => m[0]).filter((c) => !known.includes(c.toLowerCase())));
  return [...claims].map((c) => `"${c}" is a claim the intake doesn't mention. Check it is true.`);
}

const TITLES = new Set(["mr", "mrs", "ms", "miss", "dr", "prof", "chief", "engr", "sir", "alhaji", "pastor"]);

/** The old client name, or old first name, still written in the text after it was corrected. */
export function staleNames(text: string, former: string[], current: string): string[] {
  // The current name is removed first, so a small spelling fix doesn't match inside it.
  const rest = current ? text.split(current).join(" ") : text;
  const has = (name: string) => new RegExp(`(?<![\\p{L}\\p{M}])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{M}])`, "u").test(rest);
  const now = new Set(current.split(/\s+/));
  const names = former.flatMap((full) => {
    const first = full.split(/\s+/).find((w) => !TITLES.has(w.toLowerCase().replace(/\.$/, "")));
    return first && first.length > 2 && full.includes(" ") && !TITLES.has(full.split(/\s+/)[0].toLowerCase().replace(/\.$/, "")) ? [full, first] : [full];
  });
  return [...new Set(names)].filter((n) => !now.has(n) && has(n));
}

/** Block: why this section is unfinished, or null. Proper gap markers are reported separately. */
export function placeholderProblem(key: SectionKey, content: string): string | null {
  const text = content.replace(GAP_MARKER, " ");
  const hit = LEFTOVER.exec(text);
  if (hit) return `still contains a placeholder ("${hit[0]}")`;
  const min = MIN_WORDS[key];
  if (!min || text !== content) return null;
  const words = text.match(/\p{L}[\p{L}\p{M}'’-]*/gu)?.length ?? 0;
  return words < min ? `is too short to send (${words} word${words === 1 ? "" : "s"}, at least ${min} needed)` : null;
}

/** A price or timeline that is only filler. */
export const isFiller = (value: string) => LEFTOVER.test(value) || /^[x.\-?_*\s]+$/i.test(value);

/** A question for the salesperson when the notes quote a price the price field doesn't have. */
export function notesPriceQuestion(material: string | null, price: string | null): string | null {
  if (!material || !price) return null;
  const agreed = new Set((price.match(/\d[\d,]*(\.\d+)?/g) ?? []).map((n) => Number(n.replace(/,/g, ""))));
  const others = findMoney(material).filter((m) => !m.values.every((v) => agreed.has(v)));
  if (!others.length) return null;
  const quoted = [...new Set(others.map((m) => m.raw))].slice(0, 3).join(", ");
  return `The supporting material mentions ${quoted}, but the price field says "${price}". Which is right? The proposal uses the price field.`;
}

const UNIT_DAYS: Record<string, number> = { day: 1, week: 7, month: 30 };
/** Lengths of time in some text, as days, with the words as written ("6 weeks" -> 42). */
function durations(text: string): { raw: string; days: number }[] {
  const out: { raw: string; days: number }[] = [];
  for (const m of text.matchAll(/\b(\d{1,3})(?:\s*(?:-|to)\s*\d{1,3})?\s*(day|week|month)s?\b/gi)) out.push({ raw: m[0].trim(), days: Number(m[1]) * UNIT_DAYS[m[2].toLowerCase()] });
  return out;
}

/** A question for the salesperson when the notes give a length of time the timeline field doesn't have. */
export function notesTimelineQuestion(material: string | null, timeline: string | null): string | null {
  if (!material || !timeline) return null;
  const agreed = new Set(durations(timeline).map((d) => d.days));
  if (!agreed.size) return null;
  const others = durations(material).filter((d) => !agreed.has(d.days));
  if (!others.length) return null;
  const quoted = [...new Set(others.map((d) => d.raw))].slice(0, 3).join(", ");
  return `The supporting material mentions ${quoted}, but the timeline field says "${timeline}". Which is right? The proposal uses the timeline field.`;
}

type Source = Pick<Proposal, "intake"> & { supporting_material?: string | null };

/** Review: what a person has to confirm about this section as it reads now. */
export function reviewWarnings(section: Pick<Section, "content" | "source">, p: Source): string[] {
  const text = section.content.replace(GAP_MARKER, " ");
  // Price and timeline sections are copied from their fields, so their figures are the source.
  // Promises are flagged everywhere, including there.
  const figures =
    section.source === "intake"
      ? []
      : unsupportedFigures(text, { intake: p.intake, supporting_material: p.supporting_material ?? null }).map(
          (f) => `"${f}" doesn't match anything in the intake. Check it is correct.`,
        );
  const claims = section.source === "ai" ? claimWarnings(text, Object.values(p.intake).filter(Boolean).join("\n")) : [];
  return [...figures, ...claims, ...promiseWarnings(text)];
}

/** Warnings nobody has confirmed yet. A confirmation covers only what was shown at the time. */
export function unconfirmed(section: Section, p: Source): string[] {
  const now = reviewWarnings(section, p);
  return section.warnings_acknowledged ? now.filter((w) => !section.warnings.includes(w)) : [...new Set([...section.warnings, ...now])];
}

/** The sections as today's rules see them, so older drafts are held to the same standard. */
export function withCurrentChecks<T extends Proposal>(p: T): T {
  return {
    ...p,
    sections: p.sections.map((s) => {
      const warnings = reviewWarnings(s, p);
      return { ...s, warnings, warnings_acknowledged: s.warnings_acknowledged && warnings.every((w) => s.warnings.includes(w)) };
    }),
  };
}

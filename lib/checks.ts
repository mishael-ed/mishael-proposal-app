// Rules applied to the words the client will read, however they got there (AI, hand edit or
// intake). Pure, so the server and the screen reach the same answer.
import { unsupportedFigures } from "./check-ai";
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

type Source = Pick<Proposal, "intake"> & { supporting_material?: string | null };

/** Review: what a person has to confirm about this section as it reads now. */
export function reviewWarnings(section: Pick<Section, "content" | "source">, p: Source): string[] {
  const text = section.content.replace(GAP_MARKER, " ");
  // Price and timeline sections are copied from their fields, so their figures are the source.
  if (section.source === "intake") return [];
  return unsupportedFigures(text, { intake: p.intake, supporting_material: p.supporting_material ?? null }).map(
    (f) => `"${f}" doesn't match anything in the intake. Check it is correct.`,
  );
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

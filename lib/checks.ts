// Rules applied to the words the client will read, however they got there (AI, hand edit or
// intake). Pure, so the server and the screen reach the same answer.
import type { SectionKey } from "./types";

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

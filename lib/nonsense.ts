// A cheap check for keyboard mashing. It has no dictionary, so it can't judge whether real words make sense.

const KEY_ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"].flatMap((row) => [row, [...row].reverse().join("")]);
const FILLER_WORDS = new Set(["test", "testing", "lorem", "ipsum"]);

function looksReal(word: string): boolean {
  // Accents are dropped so that "Ìfẹ́" is read as "ife".
  const w = word.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  if (w.length < 2 || FILLER_WORDS.has(w)) return false;
  if (!/^[a-z]+$/.test(w)) return true; // other alphabets: not judged
  if (/^(.{1,4})\1+$/.test(w)) return false; // aaaa, asdfasdf
  if (w.length >= 3 && KEY_ROWS.some((row) => row.includes(w))) return false; // qwe, jkl
  return w.length < 4 || /[aeiouy]/.test(w);
}

/** Null if the text could be a real answer, otherwise what to tell the salesperson. */
export function nonsenseProblem(text: string, minWords: number): string | null {
  // Scripts written without spaces can't be split into words, so length stands in.
  if ((text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/gu)?.length ?? 0) >= 4) return null;
  const words = text.match(/[\p{L}\p{M}]+/gu) ?? [];
  const real = new Set(words.filter(looksReal).map((w) => w.toLowerCase()));
  const junk = words.filter((w) => w.length > 1 && !looksReal(w)).length;
  if (real.size >= minWords && junk <= real.size) return null;
  return minWords > 1
    ? "doesn't read as a real description. Write at least a short sentence about what the client needs."
    : "doesn't read as a real answer. Write it in words, or leave it blank if you don't know.";
}

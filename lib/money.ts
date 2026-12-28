// Rules for money typed by people. Pure. No floating point is used to store or compute prices:
// the price is kept as the exact text entered, and these rules only decide if it can be trusted.

const REMARKS =
  /\b(client (expects?|wants?|thinks?|will(?:n'?t| not)?|won'?t)|internal(ly)?|(do not|don'?t) (tell|share|show|mention)|(our|the) (margin|mark-?up|cost)|margin|mark-?up|negotiat\w*|(go|come) (lower|down)|floor price|bottom line|note to (self|team)|fyi)\b|\?\?/i;
const UNDECIDED = /\b(tbd|tbc|xxx+|todo|to be (decided|confirmed)|not sure|unsure)\b/i;
const ALTERNATIVES = /\b(or|maybe|perhaps|possibly|either)\b/i;

/** A figure that reads as money: symbol or code attached, or a bare number that isn't a percentage or a duration. */
const AMOUNT =
  /(?:[$£€₦]|\b(?:usd|gbp|eur|ngn)\s?)\s?\d[\d.,]*\s?[km]?|\b\d[\d.,]*\s?(?:k|m)?\s?(?:usd|gbp|eur|ngn|dollars?|pounds?|euros?|naira)\b|\b\d{1,3}(?:,\d{3})+\b|\b\d{3,}\b(?!\s?(?:%|days?|weeks?|months?|hours?))/gi;

const VALID_NUMBER = [
  /^\d+$/,
  /^\d+[.,]\d{1,2}$/, // 14500.50 or 14500,50
  /^\d{1,3}(,\d{3})+(\.\d+)?$/, // 14,500.00
  /^\d{1,3}(\.\d{3})+(,\d{1,2})?$/, // 14.500,00
  /^\d{1,2}(,\d{2})*,\d{3}(\.\d+)?$/, // 1,00,000
];

function isNegative(s: string) {
  if (/[$£€₦]\s?[-−]\s?\d/.test(s) || /\bminus\s+[$£€₦]?\s?\d/i.test(s)) return true;
  // A minus stuck to the figure, unless it follows another figure (that's a range).
  for (const m of s.matchAll(/(?<![\w.,])[-−](?=[$£€₦]?\d)/g)) {
    if (!/(\d\s?[km]?|naira|dollars|pounds)\s*$/i.test(s.slice(0, m.index))) return true;
  }
  return false;
}

const CURRENCIES: RegExp[] = [
  /\$|\busd\b|\bdollars?\b/i,
  /£|\bgbp\b|\bpounds?\b/i,
  /€|\beur\b|\beuros?\b/i,
  /₦|\bngn\b|\bnaira\b|\bN(?=\d{1,3},\d{3})/i,
  /\bkes\b|\bshillings?\b/i,
  /\bghs\b|\bcedis?\b/i,
  /\bzar\b|\brand\b/i,
];

/** Why this price text can't go in front of a client, or null if it can. A missing price is handled elsewhere. */
export function pricingProblem(price: string): string | null {
  if (isNegative(price)) return "It contains a negative amount.";
  const bad = (price.match(/\d[\d.,]*\d/g) ?? []).find((n) => !VALID_NUMBER.some((re) => re.test(n)));
  if (bad) return `"${bad}" isn't a readable number. Check the commas and decimal point.`;
  if (REMARKS.test(price)) return "It contains an internal remark. The client reads this text exactly as typed.";
  if (UNDECIDED.test(price)) return "It isn't decided yet. Leave the field empty until it is.";
  if (ALTERNATIVES.test(price) && (price.match(AMOUNT)?.length ?? 0) > 1) return "It offers two different amounts. State one price, or a clear range such as $10,000 - $12,000.";
  const currencies = CURRENCIES.filter((re) => re.test(price)).length;
  if (/\d/.test(price) && !currencies) return "Which currency is it? Add one, such as $, £, ₦ or USD.";
  if (currencies > 1) return "It mixes two currencies. State the price in one.";
  return null;
}

// ---------------------------------------------------------------- finding amounts in prose

export interface MoneyMention {
  raw: string;
  values: number[];
  currency: "usd" | "gbp" | "eur" | "ngn" | null;
  /** "marked": has a currency. "short": 5k, 2 grand. "unit": 12 per seat. */
  kind: "marked" | "short" | "unit";
}

const UNITS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30,
  forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const SCALES: Record<string, number> = { thousand: 1e3, grand: 1e3, k: 1e3, million: 1e6, m: 1e6, billion: 1e9, bn: 1e9 };

const WORD = `(?:${[...Object.keys(UNITS), "hundred", "thousand", "million", "billion"].join("|")})`;
const WORDS = `(?:\\ba\\s+(?=hundred|thousand|million|billion))?\\b${WORD}\\b(?:[\\s-]+(?:and\\s+)?${WORD}\\b)*`;
const NUM = `(?:\\d(?:[\\d.,]*\\d)?|${WORDS})`;
const SCALE = `(?:\\s?(?:k|m|bn)(?![a-z])|\\s+(?:thousand|million|billion|grand)\\b)?`;
const RANGE = `${NUM}${SCALE}(?:\\s?(?:-|–|—|to)\\s?(?:[$£€₦]\\s?)?${NUM}${SCALE})?`;
const CURRENCY_WORD = `(?:dollars?|pounds?|euros?|naira|usd|gbp|eur|ngn)\\b`;

const MENTIONS: [MoneyMention["kind"], RegExp][] = [
  ["marked", new RegExp(`(?:[$£€₦]|\\b(?:usd|gbp|eur|ngn)\\b|\\bN(?=\\d{1,3},\\d{3}))\\s?${RANGE}`, "gi")],
  ["marked", new RegExp(`(?<![$£€₦\\w.,])${RANGE}\\s?${CURRENCY_WORD}`, "gi")],
  ["unit", new RegExp(`(?<![\\w.,])${NUM}${SCALE}\\s?(?:per|/|a)\\s?(?:seat|user|licen[cs]e)s?\\b`, "gi")],
  ["short", new RegExp(`(?<![\\w.,])\\d(?:[\\d.,]*\\d)?\\s?(?:k|grand)(?![a-z])`, "gi")],
];

export function toNumber(text: string): number {
  if (/^\d/.test(text)) {
    return Number(/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(text) ? text.replace(/\./g, "").replace(",", ".") : text.replace(/,/g, ""));
  }
  let total = 0;
  let current = 0;
  for (const w of text.toLowerCase().split(/[\s-]+/)) {
    if (w === "a") current = 1;
    else if (w in UNITS) current += UNITS[w];
    else if (w === "hundred") current *= 100;
    else if (w in SCALES) {
      total += current * SCALES[w];
      current = 0;
    }
  }
  return total + current;
}

function currencyOf(s: string): MoneyMention["currency"] {
  if (/\$|usd|dollar/i.test(s)) return "usd";
  if (/£|gbp|pound/i.test(s)) return "gbp";
  if (/€|eur/i.test(s)) return "eur";
  if (/₦|ngn|naira|\bN\d/i.test(s)) return "ngn";
  return null;
}

function valuesIn(s: string): number[] {
  const re = new RegExp(`(${NUM})(\\s?(?:k|m|bn)(?![a-z])|\\s+(?:thousand|million|billion|grand)\\b)?`, "gi");
  return [...s.matchAll(re)].map((m) => toNumber(m[1]) * (SCALES[m[2]?.trim().toLowerCase() ?? ""] ?? 1));
}

export function findMoney(text: string): MoneyMention[] {
  const found: MoneyMention[] = [];
  const taken: [number, number][] = [];
  for (const [kind, re] of MENTIONS) {
    for (const m of text.matchAll(re)) {
      const [start, end] = [m.index, m.index + m[0].length];
      if (taken.some(([a, b]) => start < b && end > a)) continue;
      taken.push([start, end]);
      found.push({ raw: m[0].trim(), values: valuesIn(m[0]), currency: currencyOf(m[0]), kind });
    }
  }
  return found;
}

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

/** Why this price text can't go in front of a client, or null if it can. A missing price is handled elsewhere. */
export function pricingProblem(price: string): string | null {
  if (isNegative(price)) return "It contains a negative amount.";
  const bad = (price.match(/\d[\d.,]*\d/g) ?? []).find((n) => !VALID_NUMBER.some((re) => re.test(n)));
  if (bad) return `"${bad}" isn't a readable number. Check the commas and decimal point.`;
  if (REMARKS.test(price)) return "It contains an internal remark. The client reads this text exactly as typed.";
  if (UNDECIDED.test(price)) return "It isn't decided yet. Leave the field empty until it is.";
  if (ALTERNATIVES.test(price) && (price.match(AMOUNT)?.length ?? 0) > 1) return "It offers two different amounts. State one price, or a clear range such as $10,000 - $12,000.";
  return null;
}

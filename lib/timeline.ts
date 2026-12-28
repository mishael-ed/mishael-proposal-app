// Rules for the timeline a salesperson types. Pure.

const NUMBER = "(?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve)";
const DURATION = new RegExp(`\\b${NUMBER}(?:\\s?(?:-|–|to|and)\\s?${NUMBER})?[\\s-]*(?:business\\s|working\\s)?(?:hours?|days?|weeks?|months?|quarters?|years?|sprints?)\\b`, "gi");
const ALTERNATIVE = /\b(or|maybe|perhaps|possibly|either)\b/i;

/** Why this timeline can't be promised to a client, or null. */
export function timelineProblem(timeline: string): string | null {
  const text = timeline.replace(/\bor (less|so|sooner|fewer|earlier)\b/gi, "");
  if (ALTERNATIVE.test(text) && (text.match(DURATION)?.length ?? 0) > 1) {
    return "It gives two different timelines. State one, or a clear range such as 4-6 weeks.";
  }
  return null;
}

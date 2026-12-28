// Proposal structure (adapted from assets/proposal-template.md) and the deterministic parts of it.
// Pure: safe to import from client components.
import { suggestEmail } from "./email-hint";
import { isFiller, placeholderProblem, staleNames, unconfirmed } from "./checks";
import { FIELD_LABELS, hasMarkup, NAME_FIELDS, todayInLagos } from "./intake";
import { pricingProblem } from "./money";
import { timelineProblem } from "./timeline";
import type { Intake, IntakeKey, Proposal, Section, SectionKey, SectionSource } from "./types";

export const SECTION_DEFS: { key: SectionKey; title: string; source: SectionSource }[] = [
  { key: "introduction", title: "Introduction", source: "ai" },
  { key: "project_scope", title: "Project Scope", source: "ai" },
  { key: "recommended_approach", title: "Recommended Approach", source: "ai" },
  { key: "deliverables", title: "Deliverables", source: "ai" },
  { key: "timeline", title: "Timeline", source: "intake" },
  { key: "pricing", title: "Pricing", source: "intake" },
  { key: "next_steps", title: "Next Steps", source: "fixed" },
];

export const AI_SECTION_KEYS = SECTION_DEFS.filter((d) => d.source === "ai").map((d) => d.key) as AiSectionKey[];
export type AiSectionKey = "introduction" | "project_scope" | "recommended_approach" | "deliverables";

export function isSectionKey(s: string): s is SectionKey {
  return SECTION_DEFS.some((d) => d.key === s);
}

/** The single marker format for "a human must fill this in". Blocks approval while present. */
export const gapMarker = (what: string) => `[[NEEDS INPUT: ${what}]]`;
const GAP_RE = /\[\[NEEDS INPUT:\s*([^\]]*?)\s*\]\]/g;

export function findGaps(text: string): string[] {
  return [...text.matchAll(GAP_RE)].map((m) => m[1] || "unspecified");
}

const valueOrGap = (intake: Intake, key: IntakeKey) => intake[key] ?? gapMarker(FIELD_LABELS[key]);

/**
 * Timeline and pricing are copied from the intake word for word. The AI never writes or
 * recalculates them, so a price or date in the proposal is always one a human entered.
 */
export function buildDeterministicSections(intake: Intake): Record<"timeline" | "pricing" | "next_steps", string> {
  return {
    timeline:
      `We estimate this project can be completed within:\n\n${valueOrGap(intake, "proposed_timeline")}\n\n` +
      `This includes implementation, testing, and feedback iteration.`,
    pricing:
      `The estimated cost for this engagement is:\n\n${valueOrGap(intake, "estimated_pricing")}\n\n` +
      `If your needs change during the project, we will work with you to adjust the scope and pricing.`,
    next_steps:
      `If you are happy with this proposal, we will send over an agreement to formalize the engagement and start the project. ` +
      `You can reach us with any questions.\n\nLooking forward to working together.\n\nWarm regards,\n\n` +
      `${valueOrGap(intake, "salesperson_name")}\n\nKoya Talent`,
  };
}

export function makeSection(key: SectionKey, content: string, warnings: string[] = [], now = new Date().toISOString()): Section {
  const def = SECTION_DEFS.find((d) => d.key === key)!;
  return {
    key,
    title: def.title,
    source: def.source,
    content,
    warnings,
    warnings_acknowledged: false,
    edited_by_human: false,
    previous_content: null,
    updated_at: now,
  };
}

export function proposalTitle(intake: Intake): string {
  return `Proposal for ${intake.company_name ?? intake.client_name ?? "client"}`;
}

/** Long-form date for the document header, e.g. 28 December 2026. */
export function formatCallDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

/** The proposal as markdown: the single source for the client page, exports and the content hash. */
export function proposalMarkdown(p: Pick<Proposal, "intake" | "sections">): string {
  const { intake } = p;
  const get = (k: SectionKey) => p.sections.find((s) => s.key === k)?.content ?? "";
  const lines = [
    `# ${proposalTitle(intake)}`,
    "",
    `Prepared for ${valueOrGap(intake, "client_name")}${intake.company_name ? `, ${intake.company_name}` : ""}`,
    "",
    `Prepared by ${valueOrGap(intake, "salesperson_name")}`,
    "",
    `Date: ${formatCallDate(intake.date_of_call) ?? gapMarker(FIELD_LABELS.date_of_call)}`,
    "",
    `## 1. Introduction`,
    "",
    get("introduction"),
    "",
    `## 2. Proposed Solution`,
    "",
    `### Project Scope`,
    "",
    get("project_scope"),
    "",
    `### Recommended Approach`,
    "",
    get("recommended_approach"),
    "",
    `## 3. Deliverables`,
    "",
    get("deliverables"),
    "",
    `## 4. Timeline`,
    "",
    get("timeline"),
    "",
    `## 5. Pricing`,
    "",
    get("pricing"),
    "",
    `## 6. Next Steps`,
    "",
    get("next_steps"),
    "",
  ];
  return lines.join("\n");
}

export interface BlockingIssue {
  section?: SectionKey;
  message: string;
}

/** Everything that must be resolved before a proposal can go to an approver. */
export function blockingIssues(p: Pick<Proposal, "intake" | "sections"> & {
  supporting_material?: string | null;
  confirmed_email?: string | null;
  former_client_names?: string[];
  open_questions?: string[];
  question_answers?: Proposal["question_answers"];
}): BlockingIssue[] {
  const issues: BlockingIssue[] = [];
  if (!p.intake.client_email) issues.push({ message: "Client email is missing, so the proposal can't be delivered." });
  const to = p.intake.client_email;
  const hint = to ? suggestEmail(to) : null;
  if (hint && p.confirmed_email !== to) issues.push({ message: `Check the client email: did you mean ${hint}? Correct it, or confirm it is right.` });
  const open = (p.open_questions ?? []).filter((q) => !p.question_answers?.[q]).length;
  if (open) issues.push({ message: `${open} open question${open === 1 ? "" : "s"} from the AI to resolve or dismiss.` });
  const headerGaps = findGaps(proposalMarkdown({ intake: p.intake, sections: [] }));
  for (const g of headerGaps) issues.push({ message: `Header needs: ${g}` });
  for (const key of NAME_FIELDS) {
    if (p.intake[key] && hasMarkup(p.intake[key]!)) issues.push({ message: `${FIELD_LABELS[key]} contains HTML tags.` });
  }
  if (p.intake.date_of_call && p.intake.date_of_call > todayInLagos()) issues.push({ message: "Date of call is in the future." });
  const price = p.intake.estimated_pricing;
  const priceProblem = price ? pricingProblem(price) : null;
  if (priceProblem) issues.push({ section: "pricing", message: `Pricing: ${priceProblem}` });
  const timeProblem = p.intake.proposed_timeline ? timelineProblem(p.intake.proposed_timeline) : null;
  if (timeProblem) issues.push({ section: "timeline", message: `Timeline: ${timeProblem}` });
  for (const key of ["proposed_timeline", "estimated_pricing"] as const) {
    const value = p.intake[key];
    if (value && isFiller(value)) issues.push({ message: `${FIELD_LABELS[key]} is a placeholder ("${value}").` });
  }
  const fixed = buildDeterministicSections(p.intake);
  for (const s of p.sections) {
    // Price and timeline are copied from their fields. Anything else in there was typed around the checks.
    if ((s.key === "pricing" || s.key === "timeline") && s.content !== fixed[s.key] && !findGaps(s.content).length) {
      issues.push({ section: s.key, message: `${s.title} doesn't match its field. Enter the value again with Edit.` });
    }
    const unfinished = s.content.trim() ? placeholderProblem(s.key, s.content) : "is empty";
    if (unfinished) issues.push({ section: s.key, message: `${s.title} ${unfinished}.` });
    for (const g of findGaps(s.content)) issues.push({ section: s.key, message: `${s.title} needs input: ${g}` });
    const pending = unconfirmed(s, p).length;
    if (pending) issues.push({ section: s.key, message: `${s.title} has ${pending} item(s) to check.` });
    for (const name of staleNames(s.content, p.former_client_names ?? [], p.intake.client_name ?? "")) {
      issues.push({ section: s.key, message: `${s.title} still says "${name}", the old client name.` });
    }
    if (s.content.includes("{{")) issues.push({ section: s.key, message: `${s.title} contains an unfilled template placeholder.` });
  }
  return issues;
}

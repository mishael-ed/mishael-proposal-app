// Intake validation and normalisation. Pure functions: no I/O, no AI.
import { pricingProblem } from "./money";
import { nonsenseProblem } from "./nonsense";
import { timelineProblem } from "./timeline";
import { INTAKE_KEYS, type Intake, type IntakeKey } from "./types";

export const FIELD_LABELS: Record<IntakeKey, string> = {
  client_name: "Client name",
  client_email: "Client email",
  company_name: "Company name",
  date_of_call: "Date of call",
  salesperson_name: "Salesperson name",
  client_needs_summary: "Summary of client's needs",
  project_scope: "Project scope",
  goals_and_objectives: "Goals and objectives",
  recommended_services: "Recommended services or deliverables",
  proposed_timeline: "Proposed timeline",
  estimated_pricing: "Estimated pricing",
};

/** Without these, a proposal would have to be invented. Generation is refused. */
// What the draft is written from. Without these, Claude would have to guess, and every guess costs a call.
// Price, timeline, date and email aren't needed to write it: they are copied in as given, or marked as gaps.
export const REQUIRED_TO_GENERATE: IntakeKey[] = [
  "company_name",
  "client_name",
  "salesperson_name",
  "client_needs_summary",
  "project_scope",
  "goals_and_objectives",
  "recommended_services",
];

/** Generation may run without these, but the gap is marked and must be filled before approval. */
export const RECOMMENDED: IntakeKey[] = [
  "client_name",
  "client_email",
  "date_of_call",
  "goals_and_objectives",
  "recommended_services",
  "proposed_timeline",
  "estimated_pricing",
];

// Names are left alone: "IBM" and "Xq" are real companies.
const MIN_REAL_WORDS: [IntakeKey, number][] = [
  ["client_needs_summary", 3],
  ["project_scope", 3],
  ["goals_and_objectives", 1],
  ["recommended_services", 1],
];

export const MAX_FIELD_CHARS = 5_000;
export const MAX_NAME_CHARS = 200;
export const MAX_EMAIL_CHARS = 254;

/** Lowercases the domain only: the part before @ belongs to the recipient's server. */
export const normaliseEmail = (s: string) => s.replace(/@[^@]*$/, (domain) => domain.toLowerCase());

/** A file that isn't text shows up as null bytes or a run of replacement characters. */
export const looksBinary = (s: string) => s.includes("\u0000") || s.includes("\uFFFD");

/** Adds uploaded files to the material in order, skipping any whose text is already there. */
export function mergeFiles(material: string, files: { name: string; text: string }[]) {
  let out = material;
  let added = 0;
  const duplicates: string[] = [];
  for (const f of files) {
    if (out.includes(f.text.trim())) duplicates.push(f.name);
    else {
      out = [out, `--- ${f.name} ---\n${f.text}`].filter(Boolean).join("\n\n");
      added++;
    }
  }
  return { material: out, added, duplicates };
}
/** Names go into titles, file names and the email subject: one line, no markup. */
export const NAME_FIELDS: IntakeKey[] = ["client_name", "company_name", "salesperson_name"];
export const hasMarkup = (s: string) => /<\/?[a-z!][^>]*>/i.test(s);
export const MAX_MATERIAL_CHARS = 40_000;

// Values people type when they don't actually know. Treated as missing, never as a real value.
const PLACEHOLDERS = new Set([
  "tbd", "tbc", "n/a", "na", "none", "null", "unknown", "-", "--", "?", "??", "...",
  "to be decided", "to be confirmed", "not sure", "pending", "xxx", "todo",
]);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export interface IntakeResult {
  intake: Intake;
  supporting_material: string | null;
  /** Field -> message. Non-empty means the request must be rejected. */
  errors: Record<string, string>;
  /** Recommended fields that are missing. Generation continues, gaps get marked. */
  missing: IntakeKey[];
}

function clean(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string" && typeof value !== "number") return null;
  const s = String(value).replace(/\r\n/g, "\n").replace(/[ \t]+\n/g, "\n").trim();
  if (s === "") return null;
  if (PLACEHOLDERS.has(s.toLowerCase())) return null;
  return s;
}

/** Today as YYYY-MM-DD where the business is. */
export const todayInLagos = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

/** Accepts YYYY-MM-DD only (what <input type=date> sends) and checks it is a real calendar date. */
export function parseCallDate(s: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  if (y < 2000 || y > 2100) return null;
  return s;
}

export function validateIntake(raw: unknown, rawMaterial?: unknown): IntakeResult {
  const errors: Record<string, string> = {};
  const src = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const intake = {} as Intake;

  for (const key of INTAKE_KEYS) {
    const v = src[key];
    if (v !== undefined && v !== null && typeof v !== "string" && typeof v !== "number") {
      errors[key] = `${FIELD_LABELS[key]} must be text.`;
      intake[key] = null;
      continue;
    }
    let s = clean(v);
    if (s && (NAME_FIELDS.includes(key) || key === "client_email")) s = s.replace(/[\s\u0000-\u001f\u2028\u2029]+/g, " ");
    if (s && NAME_FIELDS.includes(key) && hasMarkup(s)) errors[key] = `${FIELD_LABELS[key]} can't contain HTML tags.`;
    const limit = NAME_FIELDS.includes(key) ? MAX_NAME_CHARS : key === "client_email" ? MAX_EMAIL_CHARS : MAX_FIELD_CHARS;
    if (s && s.length > limit) {
      errors[key] = `${FIELD_LABELS[key]} is ${s.length.toLocaleString()} characters; the limit is ${limit.toLocaleString()}.`;
    }
    intake[key] = s;
  }

  if (intake.client_email) {
    intake.client_email = normaliseEmail(intake.client_email);
    if (!EMAIL_RE.test(intake.client_email)) errors.client_email = "Client email doesn't look like an email address.";
  }
  if (intake.date_of_call && !parseCallDate(intake.date_of_call)) {
    errors.date_of_call = "Date of call must be a real date (YYYY-MM-DD).";
  } else if (intake.date_of_call && intake.date_of_call > todayInLagos()) {
    errors.date_of_call = "Date of call is in the future. Check the year.";
  }

  if (intake.estimated_pricing && !errors.estimated_pricing) {
    const problem = pricingProblem(intake.estimated_pricing);
    if (problem) errors.estimated_pricing = `Estimated pricing can't be used. ${problem}`;
  }

  if (intake.proposed_timeline && !errors.proposed_timeline) {
    const problem = timelineProblem(intake.proposed_timeline);
    if (problem) errors.proposed_timeline = `Proposed timeline can't be used. ${problem}`;
  }

  // Checked here, in code, so keyboard mashing never costs an AI call.
  for (const [key, minWords] of MIN_REAL_WORDS) {
    const problem = intake[key] && !errors[key] ? nonsenseProblem(intake[key], minWords) : null;
    if (problem) errors[key] = `${FIELD_LABELS[key]} ${problem}`;
  }

  for (const key of REQUIRED_TO_GENERATE) {
    if (!intake[key] && !errors[key]) {
      errors[key] = `${FIELD_LABELS[key]} is required. Without it the proposal would have to be made up.`;
    }
  }

  let supporting_material: string | null = null;
  if (rawMaterial !== undefined && rawMaterial !== null) {
    if (typeof rawMaterial !== "string") {
      errors.supporting_material = "Supporting material must be text.";
    } else {
      supporting_material = clean(rawMaterial);
      if (looksBinary(rawMaterial)) errors.supporting_material = "That doesn't look like text. Use a .txt or .md file saved as UTF-8, or paste the relevant parts.";
      if (supporting_material && supporting_material.length > MAX_MATERIAL_CHARS) {
        // Refuse rather than silently truncate: the salesperson should choose what to keep.
        errors.supporting_material = `Supporting material is ${supporting_material.length.toLocaleString()} characters; the limit is ${MAX_MATERIAL_CHARS.toLocaleString()}. Trim it to the relevant parts.`;
      }
    }
  }

  const missing = RECOMMENDED.filter((k) => !intake[k] && !errors[k]);
  return { intake, supporting_material, errors, missing };
}

/** Stable text form used for the duplicate-detection fingerprint. */
export function canonicalIntake(intake: Intake, material: string | null): string {
  const norm = (s: string | null) => (s ?? "").toLowerCase().replace(/\s+/g, " ").trim();
  const parts = INTAKE_KEYS.map((k) => `${k}=${norm(intake[k])}`);
  parts.push(`material=${norm(material)}`);
  return parts.join("\n");
}

export function isValidEmail(s: string | null | undefined): boolean {
  return !!s && EMAIL_RE.test(s);
}

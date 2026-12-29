// Shared types. Kept free of server-only imports so client components can use them.

export const INTAKE_KEYS = [
  "client_name",
  "client_email",
  "company_name",
  "date_of_call",
  "salesperson_name",
  "client_needs_summary",
  "project_scope",
  "goals_and_objectives",
  "recommended_services",
  "proposed_timeline",
  "estimated_pricing",
] as const;

export type IntakeKey = (typeof INTAKE_KEYS)[number];

/** Normalised intake: a missing value is null, never "" or "0". Missing is not zero. */
export type Intake = Record<IntakeKey, string | null>;

export type SectionKey =
  | "introduction"
  | "project_scope"
  | "recommended_approach"
  | "deliverables"
  | "timeline"
  | "pricing"
  | "next_steps";

/** Who produced a section: Claude, the salesperson's intake (verbatim), or fixed template text. */
export type SectionSource = "ai" | "intake" | "fixed";

export interface Section {
  key: SectionKey;
  title: string;
  source: SectionSource;
  content: string;
  /** Figures in AI text that could not be traced to the intake or supporting material. */
  warnings: string[];
  /** Salesperson confirmed they checked the warnings for this exact content. */
  warnings_acknowledged: boolean;
  edited_by_human: boolean;
  previous_content: string | null;
  updated_at: string;
}

export type Role = "salesperson" | "manager";

export interface User {
  email: string;
  name: string;
  role: Role;
}

export type ProposalStatus =
  | "generating"
  | "generation_failed"
  | "draft"
  | "pending_approval"
  | "changes_requested"
  | "approved"
  | "sending"
  | "needs_checking"
  | "sent"
  | "exported";

/** States in which the client may already have the proposal, so their link works. */
export const CLIENT_VISIBLE: ProposalStatus[] = ["sending", "needs_checking", "sent", "exported"];

export interface Approval {
  approved_by: string;
  approved_at: string;
  /** Hash of the exact section content that was approved. Any edit breaks the match. */
  approved_hash: string;
  note: string | null;
}

export interface Delivery {
  mode: "email" | "export";
  to: string;
  /** Set when the email went somewhere other than the client (test setup). */
  redirected_to?: string | null;
  subject: string;
  body: string;
  public_url: string;
  message_id: string | null;
  delivered_at: string;
  /** Set when a manager confirmed an unclear send had arrived. */
  confirmed_by?: string;
}

export interface QuestionAnswer {
  action: "resolved" | "dismissed";
  reason: string;
  by: string;
  at: string;
}

/** A copy of exactly what was approved or sent. Only ever added to. */
export interface KeptVersion {
  kind: "approved" | "sent";
  at: string;
  by: string;
  version: number;
  client_email: string | null;
  content_hash: string;
  markdown: string;
}

export interface FinalDocument {
  markdown: string;
  content_hash: string;
  created_at: string;
}

export interface LastError {
  action: string;
  step: string;
  message: string;
  run_id: string;
  at: string;
}

export interface Proposal {
  id: string;
  fingerprint: string;
  /** Email of the salesperson who owns it. Missing on records made before accounts existed. */
  created_by?: string;
  status: ProposalStatus;
  version: number;
  created_at: string;
  updated_at: string;
  intake: Intake;
  supporting_material: string | null;
  sections: Section[];
  open_questions: string[];
  question_answers?: Record<string, QuestionAnswer>;
  material_notes: string[];
  ai_model: string | null;
  submitted_hash: string | null;
  submitted_by: string | null;
  review_note: string | null;
  approval: Approval | null;
  public_token: string;
  final_document: FinalDocument | null;
  delivery: Delivery | null;
  /** Counts deliberate resends, so each gets its own idempotency key. */
  send_attempt?: number;
  /** A recipient address that looked like a typo and was confirmed as correct. */
  confirmed_email?: string | null;
  /** Earlier spellings of the client name, so the old one can't stay in the text. */
  former_client_names?: string[];
  history?: KeptVersion[];
  /** The sent proposal this one is a new version of. */
  revision_of?: string;
  /** The client link was turned off. */
  revoked?: { at: string; by: string; reason: string } | null;
  /** Deleted by its salesperson before it was ever sent. Hidden everywhere; the row and its activity stay for the record. */
  deleted?: { at: string; by: string } | null;
  last_error: LastError | null;
}

export type EventStatus = "started" | "succeeded" | "failed" | "info";

export interface ProposalEvent {
  id: string;
  proposal_id: string | null;
  run_id: string;
  action: string;
  step: string | null;
  status: EventStatus;
  message: string;
  detail: Record<string, unknown> | null;
  created_at: string;
}

/** Shape every API error response uses, so the UI can always say what failed and where. */
export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    step?: string;
    run_id?: string;
    proposal_id?: string;
    fields?: Record<string, string>;
    detail?: string;
  };
}

/** Never sent, so the salesperson may delete them. Sent proposals stay as the record. */
export const DELETABLE: ProposalStatus[] = ["draft", "changes_requested", "generation_failed"];

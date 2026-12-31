import "server-only";
import { notesPriceQuestion, notesTimelineQuestion, reviewWarnings, withCurrentChecks } from "../checks";
import { hasMarkup, isValidEmail, validateIntake, normaliseEmail, FIELD_LABELS, MAX_EMAIL_CHARS, MAX_NAME_CHARS } from "../intake";
import {
  AI_SECTION_KEYS,
  blockingIssues,
  buildDeterministicSections,
  findGaps,
  makeSection,
  proposalMarkdown,
  proposalTitle,
  type AiSectionKey,
} from "../sections";
import { CLIENT_VISIBLE, DELETABLE, type IntakeKey, type KeptVersion, type QuestionAnswer, type Proposal, type ProposalStatus, type Section, type SectionKey, type User } from "../types";
import { extractFromTranscript, generateSections, regenerateSection, updateSections } from "./ai";
import { parseTranscript, verifyCandidates } from "../transcript";
import { AI_BUDGET_MS, isStale, MAX_SECTION_CHARS } from "../limits";
import { sentBefore } from "../repeat";
import { appendMaterial } from "../material";
import { emailRedirect } from "./redirect";
import { config, publicBaseUrl } from "./config";
import { renderClientEmail, emailMode, sendEmail } from "./email";
import { clientPdf } from "./pdf";
import { AppError } from "./errors";
import { contentHash, fingerprint, newId, newToken, sha256 } from "./hash";
import { maybeDrill, Run, type DrillStep } from "./runs";
import { getStore, type Store } from "./store";

const EDITABLE: ProposalStatus[] = ["draft", "changes_requested", "pending_approval", "approved"];

// ---------------------------------------------------------------- helpers

async function load(store: Store, id: string): Promise<Proposal> {
  const p = await store.getProposal(id);
  if (!p || p.deleted) throw new AppError("not_found", "That proposal doesn't exist.", 404);
  return p;
}

/** Managers see everything. A salesperson sees only their own. */
const canSee = (user: User, p: Proposal) => user.role === "manager" || p.created_by === user.email;

async function loadFor(store: Store, id: string, user: User): Promise<Proposal> {
  const p = await load(store, id);
  // Same answer as a missing record, so ids can't be probed.
  if (!canSee(user, p)) throw new AppError("not_found", "That proposal doesn't exist.", 404);
  // Delivered proposals are history and are shown as they were.
  return EDITABLE.includes(p.status) ? withCurrentChecks(p) : p;
}

function requireSalesperson(user: User) {
  if (user.role !== "salesperson") {
    throw new AppError("forbidden", "Only the salesperson can write or change a proposal. Managers approve or request changes.", 403);
  }
}

function conflict(): AppError {
  return new AppError(
    "version_conflict",
    "This proposal changed since you opened it (another tab or person updated it). Reload to see the latest version; nothing was overwritten.",
    409,
  );
}

function checkVersion(p: Proposal, expected: unknown) {
  if (typeof expected !== "number") {
    throw new AppError("version_required", "Reload the page and try again. The request didn't say which version of the proposal it was looking at.", 422);
  }
  if (expected !== p.version) throw conflict();
}

const isStuck = (p: Proposal) => isStale(p.updated_at);

/**
 * Any change to client-visible content while awaiting or holding approval sends the proposal
 * back to draft. Approval always refers to the exact text the client will get.
 */
function contentChangePatch(p: Proposal): Partial<Proposal> {
  if (p.status === "pending_approval" || p.status === "approved") {
    return { status: "draft", approval: null, submitted_hash: null };
  }
  return {};
}

function assertEditable(p: Proposal) {
  if (!EDITABLE.includes(p.status)) {
    const why: Partial<Record<ProposalStatus, string>> = {
      generating: "It is still being generated.",
      generation_failed: "Generation failed. Retry generation first.",
      sending: "It is being delivered.",
      needs_checking: "It may already have reached the client. A manager needs to check.",
      sent: "It has already been sent to the client.",
      exported: "It has already been finalised for the client.",
    };
    throw new AppError("locked", `This proposal can't be edited. ${why[p.status] ?? ""}`.trim(), 409);
  }
}

/** The history with one more copy on the end. Entries already there are never touched. */
function keep(p: Proposal, kind: KeptVersion["kind"], by: string): KeptVersion[] {
  return [...(p.history ?? []), { kind, by, at: new Date().toISOString(), version: p.version, client_email: p.intake.client_email, content_hash: contentHash(p), markdown: proposalMarkdown(p) }];
}

// ---------------------------------------------------------------- generate

export async function createProposal(body: Record<string, unknown>, user: User, drill: DrillStep | null) {
  requireSalesperson(user);
  // The salesperson is whoever is signed in, not whatever the form says.
  const raw = body.intake && typeof body.intake === "object" ? body.intake : {};
  const v = validateIntake({ ...raw, salesperson_name: user.name }, body.supporting_material);
  if (Object.keys(v.errors).length) {
    throw new AppError("invalid_intake", "Some details need fixing before a proposal can be generated.", 422, { fields: v.errors });
  }
  // Which values were read from call notes, for the log.
  const transcript = (body.transcript ?? {}) as { filled?: unknown };
  const list = (x: unknown) => (Array.isArray(x) ? x.filter((k): k is string => typeof k === "string") : []);

  const store = getStore();
  const now = new Date().toISOString();
  const draft: Proposal = {
    id: newId(),
    fingerprint: fingerprint(user.email, v.intake, v.supporting_material),
    created_by: user.email,
    status: "generating",
    version: 1,
    created_at: now,
    updated_at: now,
    intake: v.intake,
    supporting_material: v.supporting_material,
    sections: [],
    open_questions: [],
    material_notes: [],
    ai_model: null,
    submitted_hash: null,
    submitted_by: null,
    review_note: null,
    approval: null,
    public_token: newToken(),
    final_document: null,
    delivery: null,
    last_error: null,
  };

  const { created, proposal } = await store.insertProposal(draft);
  if (!created) {
    // Same intake + material already exists: reuse it instead of paying for a second draft.
    return { proposal, existing: true, missing: v.missing };
  }
  const fromCall = list(transcript.filled).slice(0, 12);
  if (fromCall.length) {
    const run = await Run.start(store, proposal.id, "transcript_values", user.email);
    await run.succeed(`Filled from call notes: ${fromCall.join(", ")}`);
  }
  const result = await runGeneration(store, proposal, user, drill);
  return { proposal: result, existing: false, missing: v.missing };
}

export async function retryGeneration(id: string, expectedVersion: unknown, user: User, drill: DrillStep | null) {
  requireSalesperson(user);
  const store = getStore();
  const p = await loadFor(store, id, user);
  checkVersion(p, expectedVersion);
  const allowed = p.status === "generation_failed" || (p.status === "generating" && isStuck(p));
  if (!allowed) throw new AppError("not_retryable", "Generation can only be retried after it has failed.", 409);
  const locked = await store.updateProposal(p.id, p.version, { status: "generating", last_error: null });
  if (!locked) throw conflict();
  return runGeneration(store, locked, user, drill);
}

async function runGeneration(store: Store, p: Proposal, user: User, drill: DrillStep | null): Promise<Proposal> {
  let run: Run;
  try {
    run = await Run.start(store, p.id, "generate", user.email, drill);
  } catch (e) {
    await markGenerationFailed(store, p.id);
    throw e;
  }
  try {
    run.at("ai");
    maybeDrill(drill, "ai");
    const out = await generateSections(store, { proposalId: p.id, runId: run.id }, p.intake, p.supporting_material);

    run.at("validate");
    const now = new Date().toISOString();
    const fixed = buildDeterministicSections(p.intake);
    const sections: Section[] = [
      ...AI_SECTION_KEYS.map((k) => makeSection(k, out[k].trim(), reviewWarnings({ content: out[k], source: "ai" }, p), now)),
      makeSection("timeline", fixed.timeline, [], now),
      makeSection("pricing", fixed.pricing, [], now),
      makeSection("next_steps", fixed.next_steps, [], now),
    ];

    run.at("save");
    const fresh = await load(store, p.id);
    const saved = await store.updateProposal(fresh.id, fresh.version, {
      status: "draft",
      sections,
      open_questions: [notesPriceQuestion(p.supporting_material, p.intake.estimated_pricing) ?? "", notesTimelineQuestion(p.supporting_material, p.intake.proposed_timeline) ?? "", ...out.open_questions]
        .map((q) => q.trim())
        .filter(Boolean)
        .slice(0, 20),
      material_notes: out.material_used.map((q) => q.trim()).filter(Boolean).slice(0, 20),
      ai_model: config.aiFake() ? "test-mode" : config.model(),
      approval: null,
      submitted_hash: null,
      last_error: null,
    });
    if (!saved) throw conflict();

    const gaps = sections.flatMap((s) => findGaps(s.content));
    const warnings = sections.reduce((n, s) => n + s.warnings.length, 0);
    await run.succeed(`Draft generated: ${gaps.length} gap(s) marked, ${warnings} figure(s) flagged`, { gaps, warnings });
    return saved;
  } catch (e) {
    await markGenerationFailed(store, p.id);
    const err = await run.fail(e, p);
    err.message += " Your intake is saved, so it's safe to open this proposal and retry.";
    err.opts.proposal_id = p.id;
    throw err;
  }
}

async function markGenerationFailed(store: Store, id: string) {
  try {
    const fresh = await store.getProposal(id);
    if (fresh && fresh.status === "generating") await store.updateProposal(id, fresh.version, { status: "generation_failed" });
  } catch (e) {
    console.error("[generate] could not mark failed:", e);
  }
}

/**
 * The client wants changes after sending. The sent proposal stays exactly as it was; this
 * copies it into a new draft that has to be approved again. No AI call.
 */
export async function reviseProposal(id: string, user: User) {
  requireSalesperson(user);
  const store = getStore();
  const p = await loadFor(store, id, user);
  if (p.status !== "sent" && p.status !== "exported") {
    throw new AppError("bad_state", "Only a proposal that has been sent needs a new version. Edit this one instead.", 409);
  }
  const now = new Date().toISOString();
  const { created, proposal } = await store.insertProposal({
    ...p,
    id: newId(),
    // One new version per sent proposal, however many times the button is pressed.
    fingerprint: sha256(`revision-of=${p.id}`),
    revision_of: p.id,
    status: "draft",
    version: 1,
    created_at: now,
    updated_at: now,
    public_token: newToken(),
    submitted_hash: null,
    submitted_by: null,
    review_note: null,
    approval: null,
    final_document: null,
    delivery: null,
    last_error: null,
    history: [],
    revoked: null,
    send_attempt: 0,
  });
  if (created) {
    const run = await Run.start(store, proposal.id, "new_version", user.email);
    await run.succeed(`New version of the proposal sent on ${p.delivery?.delivered_at.slice(0, 10) ?? "an earlier date"}`, { from: p.id });
  }
  return { proposal: withCurrentChecks(proposal) };
}

// ---------------------------------------------------------------- edit / regenerate

export async function editSection(id: string, key: SectionKey, body: Record<string, unknown>, user: User) {
  requireSalesperson(user);
  const store = getStore();
  const p = await loadFor(store, id, user);
  checkVersion(p, body.expected_version);
  assertEditable(p);
  if (p.sections.find((s) => s.key === key)?.source === "intake") {
    throw new AppError("use_field", "Price and timeline are changed in their own field, so they can be checked.", 422);
  }
  const content = typeof body.content === "string" ? body.content.replace(/\r\n/g, "\n").trim() : "";
  if (!content) throw new AppError("invalid_content", "A section can't be empty.", 422);
  if (content.length > MAX_SECTION_CHARS) throw new AppError("invalid_content", `A section can be at most ${MAX_SECTION_CHARS.toLocaleString()} characters.`, 422);

  const sections = p.sections.map((s) =>
    s.key !== key
      ? s
      : {
          ...s,
          content,
          previous_content: s.content,
          edited_by_human: true,
          warnings: reviewWarnings({ content, source: s.source }, p),
          warnings_acknowledged: false,
          updated_at: new Date().toISOString(),
        },
  );
  if (!p.sections.some((s) => s.key === key)) throw new AppError("not_found", "That section doesn't exist.", 404);

  const before = p.sections.find((s) => s.key === key)!.warnings.length;
  const after = sections.find((s) => s.key === key)!.warnings.length;
  const run = await Run.start(store, p.id, "edit_section", user.email);
  const saved = await store.updateProposal(p.id, p.version, { sections, ...contentChangePatch(p) });
  if (!saved) throw await run.fail(conflict());
  await run.succeed(
    `${key} edited by hand${p.status === "approved" || p.status === "pending_approval" ? "; approval withdrawn" : ""}${after < before ? `; ${before - after} warning(s) no longer apply` : ""}`,
  );
  return saved;
}

export async function regenerate(id: string, key: SectionKey, body: Record<string, unknown>, user: User, drill: DrillStep | null) {
  requireSalesperson(user);
  if (!(AI_SECTION_KEYS as string[]).includes(key)) {
    throw new AppError("not_ai_section", "Only AI-written sections can be regenerated. Timeline, pricing and next steps come from the intake. Edit them by hand.", 422);
  }
  const instruction = typeof body.instruction === "string" && body.instruction.trim() ? body.instruction.trim() : null;
  if (instruction && instruction.length > 500) throw new AppError("invalid_instruction", "Keep the instruction under 500 characters.", 422);

  const store = getStore();
  const p = await loadFor(store, id, user);
  checkVersion(p, body.expected_version);
  assertEditable(p);

  const run = await Run.start(store, p.id, "regenerate_section", user.email, drill);
  try {
    run.at("ai");
    maybeDrill(drill, "ai");
    const out = await regenerateSection(store, { proposalId: p.id, runId: run.id }, p, key as AiSectionKey, instruction);

    run.at("save");
    // Only this section changes. Saving is compare-and-set against the version we read, so if
    // someone edited another section during the AI call we refuse rather than overwrite it.
    const sections = p.sections.map((s) =>
      s.key !== key
        ? s
        : {
            ...s,
            content: out.content.trim(),
            previous_content: s.content,
            edited_by_human: false,
            warnings: reviewWarnings({ content: out.content, source: "ai" }, p),
            warnings_acknowledged: false,
            updated_at: new Date().toISOString(),
          },
    );
    const questions = [...new Set([...p.open_questions, ...out.open_questions.map((q) => q.trim()).filter(Boolean)])].slice(0, 30);
    const saved = await store.updateProposal(p.id, p.version, { sections, open_questions: questions, ...contentChangePatch(p) });
    if (!saved) throw conflict();
    await run.succeed(`${key} regenerated${instruction ? ` with instruction: "${instruction}"` : ""}`);
    return saved;
  } catch (e) {
    const err = await run.fail(e, p);
    if (err.status !== 409) err.message += " The section is unchanged, so it's safe to try again.";
    throw err;
  }
}

/**
 * New information for an existing draft: it is saved, and the AI changes only the sections it
 * affects, keeping the rest (hand edits included) word for word. One step, so if the AI fails
 * nothing is saved. Price, timeline and next steps are never touched.
 */
export async function addMaterial(id: string, body: Record<string, unknown>, user: User, drill: DrillStep | null) {
  requireSalesperson(user);
  const store = getStore();
  const p = await loadFor(store, id, user);
  checkVersion(p, body.expected_version);
  assertEditable(p);
  const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" }).format(new Date());
  const { material, added, error } = appendMaterial(p.supporting_material, body.text, date);
  if (!material) throw new AppError("invalid_material", error!, 422);

  const run = await Run.start(store, p.id, "add_material", user.email, drill);
  try {
    run.at("ai");
    maybeDrill(drill, "ai");
    // Up to three AI calls in a row: together they must finish before the request is cut off.
    const deadline = Date.now() + AI_BUDGET_MS;
    const { filled, skipped } = await findDetails(store, run.id, p, material, added!, deadline);
    const intake = { ...p.intake };
    for (const f of filled) intake[f.field] = f.value;
    // The AI writes from the completed intake, so it sees what was just filled in.
    const withNotes = { ...p, intake, supporting_material: material };
    const out = await updateSections(store, { proposalId: p.id, runId: run.id, deadline }, withNotes, added!);

    run.at("save");
    const now = new Date().toISOString();
    const changed: string[] = [];
    const fixed = buildDeterministicSections(intake);
    const termSection = { estimated_pricing: "pricing", proposed_timeline: "timeline" } as const;
    const sections = p.sections.map((s) => {
      // Price and timeline are written by code from their fields, never by the AI.
      if (filled.some((f) => termSection[f.field as keyof typeof termSection] === s.key)) {
        changed.push(s.title);
        return { ...makeSection(s.key, fixed[s.key as "pricing" | "timeline"], [], now), previous_content: s.content };
      }
      if (!(AI_SECTION_KEYS as string[]).includes(s.key)) return s;
      const content = out[s.key as AiSectionKey].trim();
      if (!content || content === s.content) return s;
      changed.push(s.title);
      return { ...s, content, previous_content: s.content, edited_by_human: false, warnings: reviewWarnings({ content, source: "ai" }, withNotes), warnings_acknowledged: false, updated_at: now };
    });
    // Older amounts don't matter once the newest one is in. Ask only if the new text quotes
    // an amount that wasn't taken as the price.
    const price = filled.some((f) => f.field === "estimated_pricing") ? null : notesPriceQuestion(added!, p.intake.estimated_pricing);
    const timeline = filled.some((f) => f.field === "proposed_timeline") ? null : notesTimelineQuestion(added!, p.intake.proposed_timeline);
    // Answered questions are history. The unanswered ones are replaced, so those the new
    // information settles go away instead of piling up.
    const answered = p.open_questions.filter((q) => p.question_answers?.[q]);
    const questions = [...new Set([...answered, ...(price ? [price] : []), ...(timeline ? [timeline] : []), ...out.open_questions.map((q) => q.trim()).filter(Boolean)])].slice(0, 30);
    // Approval covers the exact text, and a new question holds back anything waiting.
    const holds = changed.length > 0 || filled.length > 0 || questions.some((q) => !p.open_questions.includes(q));
    const oldName = filled.find((f) => f.field === "client_name")?.was;
    const saved = await store.updateProposal(p.id, p.version, {
      // So the old name can't stay in the text.
      ...(oldName ? { former_client_names: [...new Set([...(p.former_client_names ?? []), oldName])].filter((n) => n !== intake.client_name) } : {}),
      intake,
      supporting_material: material,
      sections,
      open_questions: questions,
      material_notes: [...p.material_notes, ...out.material_used.map((q) => q.trim()).filter(Boolean)].slice(-20),
      ...(holds ? contentChangePatch(p) : {}),
    });
    if (!saved) throw conflict();
    const what = [...filled.map((f) => `${FIELD_LABELS[f.field]} ${f.was ? `changed from "${f.was}" to` : "set to"} "${f.value}"`), ...(changed.length ? [`updated ${changed.join(", ")}`] : [])];
    await run.succeed(what.length ? `New information added; ${what.join("; ")}` : "New information added; no section needed changing");
    return { proposal: saved, changed, filled, skipped };
  } catch (e) {
    const err = await run.fail(e, p);
    if (err.status !== 409) err.message += " Nothing was changed, so it's safe to try again.";
    throw err;
  }
}

/** Intake fields that new information can set. */
const FILLABLE: IntakeKey[] = ["client_name", "client_email", "date_of_call", "goals_and_objectives", "recommended_services", "proposed_timeline", "estimated_pricing"];
/** Facts with one right answer, where the newest one replaces the old. The prose fields are only filled when empty. */
const NEWEST_WINS: IntakeKey[] = ["client_name", "client_email", "date_of_call", "proposed_timeline", "estimated_pricing"];

/**
 * What the added information says about the intake fields. The text just added comes first and
 * can replace a value; notes added earlier only fill what is still empty. Each value is traced to
 * a line and passes the same checks as the intake form. The original supporting material isn't
 * read, because it can quote other clients.
 */
async function findDetails(store: Store, runId: string, p: Proposal, material: string, added: string, deadline: number) {
  const filled: { field: IntakeKey; value: string; was: string | null }[] = [];
  const skipped: { field: IntakeKey; reason: string }[] = [];

  const read = async (text: string, fields: IntakeKey[]) => {
    const lines = fields.length ? parseTranscript(text).lines : undefined;
    if (!lines) return;
    const { suggestions, rejected } = verifyCandidates(lines, await extractFromTranscript(store, { runId, deadline }, lines));
    for (const s of suggestions.filter((x) => fields.includes(x.field))) {
      const was = p.intake[s.field];
      const checked = validateIntake({ ...p.intake, [s.field]: s.value });
      const value = checked.intake[s.field];
      if (checked.errors[s.field]) skipped.push({ field: s.field, reason: checked.errors[s.field] });
      else if (value && value.toLowerCase() !== was?.toLowerCase()) filled.push({ field: s.field, value, was });
    }
    for (const r of rejected) if ((fields as string[]).includes(r.field)) skipped.push({ field: r.field as IntakeKey, reason: r.reason });
  };

  await read(added, FILLABLE.filter((k) => !p.intake[k] || NEWEST_WINS.includes(k)));
  const since = material.indexOf("--- Added ");
  const notes = since >= 0 ? material.slice(since) : "";
  // Only worth a second look if there are notes from before this addition.
  if (notes.replace(/--- Added [^\n]*---/g, "").trim() !== added.trim()) {
    await read(notes, FILLABLE.filter((k) => !p.intake[k] && !filled.some((f) => f.field === k)));
  }
  return { filled, skipped };
}

/**
 * Records how an AI question was dealt with. A written reason is only a note. A new price or
 * timeline sent with it (`change`) is checked like the intake and written into the proposal, in
 * the same save as the answer, so one can't happen without the other.
 */
export async function answerQuestion(id: string, body: Record<string, unknown>, user: User) {
  requireSalesperson(user);
  const store = getStore();
  const p = await loadFor(store, id, user);
  checkVersion(p, body.expected_version);
  assertEditable(p);
  const question = typeof body.question === "string" ? body.question : "";
  if (!p.open_questions.includes(question)) throw new AppError("not_found", "That question isn't on this proposal.", 404);

  const change = body.change && typeof body.change === "object" ? (body.change as Record<string, unknown>) : null;
  let patch: Partial<Proposal> = {};
  let changed: string | null = null;
  let action: QuestionAnswer["action"] | null = body.action === "resolved" || body.action === "dismissed" ? body.action : null;
  let reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";

  if (change) {
    const field = change.field === "estimated_pricing" || change.field === "proposed_timeline" ? change.field : null;
    if (!field) throw new AppError("invalid_terms", "Only the price or the timeline can be changed this way.", 422);
    const checked = validateIntake({ ...p.intake, [field]: change.value });
    const value = checked.intake[field];
    if (!value) throw new AppError("invalid_terms", "Type the value the proposal should show.", 422);
    if (checked.errors[field]) throw new AppError("invalid_terms", checked.errors[field]!, 422);
    const name = field === "estimated_pricing" ? "Price" : "Timeline";
    action = "resolved";
    if (value === p.intake[field]) reason = `${name} kept as "${value}"`;
    else {
      const key = field === "estimated_pricing" ? "pricing" : "timeline";
      const intake = { ...p.intake, [field]: value };
      const text = buildDeterministicSections(intake)[key];
      const now = new Date().toISOString();
      const sections = p.sections.map((s) => (s.key === key ? { ...makeSection(s.key, text, [], now), previous_content: s.content, edited_by_human: true } : s));
      patch = { intake, sections, ...contentChangePatch(p) };
      reason = changed = `${name} changed from "${p.intake[field] ?? "nothing"}" to "${value}"`;
    }
  }
  if (!action || reason.length < 3) throw new AppError("reason_required", "Say how it was resolved, or why it doesn't matter.", 422, { fields: { reason: "Required" } });

  const run = await Run.start(store, p.id, "answer_question", user.email);
  const answer: QuestionAnswer = { action, reason, by: user.name, at: new Date().toISOString() };
  const question_answers = { ...p.question_answers, [question]: answer };
  const saved = await store.updateProposal(p.id, p.version, { ...patch, question_answers });
  if (!saved) throw await run.fail(conflict());
  await run.succeed(`${changed ? `${changed}. ` : ""}Question ${action}: "${question.slice(0, 120)}" (${reason})`);
  return saved;
}

/** The only way to change the price or timeline after generation: validated like the intake, copied by code. */
export async function updateTerms(id: string, body: Record<string, unknown>, user: User) {
  requireSalesperson(user);
  const store = getStore();
  const p = await loadFor(store, id, user);
  checkVersion(p, body.expected_version);
  assertEditable(p);

  const keys = (["estimated_pricing", "proposed_timeline", "date_of_call"] as const).filter((k) => k in body);
  if (!keys.length) throw new AppError("invalid_terms", "Give a price, a timeline or a call date to change.", 422);
  const v = validateIntake({ ...p.intake, ...Object.fromEntries(keys.map((k) => [k, body[k]])) });
  const fields = Object.fromEntries(keys.filter((k) => v.errors[k]).map((k) => [k, v.errors[k]]));
  if (Object.keys(fields).length) throw new AppError("invalid_terms", "That value can't be used.", 422, { fields });

  const intake = { ...p.intake };
  for (const k of keys) intake[k] = v.intake[k];
  const fixed = buildDeterministicSections(intake);
  // The call date is in the header, not in a section.
  const sectionKey = { estimated_pricing: "pricing", proposed_timeline: "timeline", date_of_call: "date of call" } as const;
  const now = new Date().toISOString();
  const sections = p.sections.map((s) => {
    if (!keys.some((k) => sectionKey[k] === s.key)) return s;
    return { ...makeSection(s.key, fixed[s.key as "pricing" | "timeline"], [], now), previous_content: s.content, edited_by_human: true };
  });

  const run = await Run.start(store, p.id, "update_terms", user.email);
  const saved = await store.updateProposal(p.id, p.version, { intake, sections, ...contentChangePatch(p) });
  if (!saved) throw await run.fail(conflict());
  await run.succeed(`${keys.map((k) => sectionKey[k]).join(" and ")} changed${p.status === "approved" || p.status === "pending_approval" ? "; approval withdrawn" : ""}`, {
    before: Object.fromEntries(keys.map((k) => [k, p.intake[k]])),
    after: Object.fromEntries(keys.map((k) => [k, intake[k]])),
  });
  return saved;
}

export async function acknowledgeWarnings(id: string, key: SectionKey, body: Record<string, unknown>, user: User) {
  requireSalesperson(user);
  const store = getStore();
  const p = await loadFor(store, id, user);
  checkVersion(p, body.expected_version);
  assertEditable(p);
  const sections = p.sections.map((s) => (s.key === key ? { ...s, warnings_acknowledged: true } : s));
  const run = await Run.start(store, p.id, "acknowledge_figures", user.email);
  const saved = await store.updateProposal(p.id, p.version, { sections });
  if (!saved) throw await run.fail(conflict());
  await run.succeed(`Flagged figures in ${key} checked by salesperson`);
  return saved;
}

export async function updateRecipient(id: string, body: Record<string, unknown>, user: User) {
  requireSalesperson(user);
  const store = getStore();
  const p = await loadFor(store, id, user);
  checkVersion(p, body.expected_version);
  assertEditable(p);
  const name = typeof body.client_name === "string" ? body.client_name.replace(/\s+/g, " ").trim() : "";
  const email = typeof body.client_email === "string" ? normaliseEmail(body.client_email.trim()) : "";
  const fields: Record<string, string> = {};
  if (!name) fields.client_name = `${FIELD_LABELS.client_name} is required.`;
  else if (name.length > MAX_NAME_CHARS) fields.client_name = `${FIELD_LABELS.client_name} is over ${MAX_NAME_CHARS} characters.`;
  else if (hasMarkup(name)) fields.client_name = `${FIELD_LABELS.client_name} can't contain HTML tags.`;
  if (!isValidEmail(email) || email.length > MAX_EMAIL_CHARS) fields.client_email = "Enter a valid email address.";
  if (Object.keys(fields).length) throw new AppError("invalid_recipient", "Check the client details.", 422, { fields });

  const intake = { ...p.intake, client_name: name, client_email: email };
  const run = await Run.start(store, p.id, "update_recipient", user.email);
  const changed = name !== p.intake.client_name || email !== p.intake.client_email;
  const confirmed = body.confirm_email === true ? email : p.confirmed_email;
  const old = p.intake.client_name;
  const former_client_names = [...new Set([...(p.former_client_names ?? []), ...(old && old !== name ? [old] : [])])].filter((n) => n !== name);
  const saved = await store.updateProposal(p.id, p.version, { intake, confirmed_email: confirmed, former_client_names, ...(changed ? contentChangePatch(p) : {}) });
  if (!saved) throw await run.fail(conflict());
  await run.succeed(body.confirm_email === true ? `Client name/email saved; ${user.name} confirmed the address ${email} is correct` : "Client name/email updated");
  return saved;
}

// ---------------------------------------------------------------- approval

export async function submitForApproval(id: string, body: Record<string, unknown>, user: User) {
  requireSalesperson(user);
  const store = getStore();
  const p = await loadFor(store, id, user);
  checkVersion(p, body.expected_version);
  if (p.status !== "draft" && p.status !== "changes_requested") {
    throw new AppError("bad_state", "Only a draft can be submitted for approval.", 409);
  }
  const issues = blockingIssues(p);
  if (issues.length) {
    throw new AppError("not_ready", `Resolve ${issues.length} issue(s) before submitting: ${issues.map((i) => i.message).join(" ")}`, 422);
  }
  const run = await Run.start(store, p.id, "submit_for_approval", user.email);
  const saved = await store.updateProposal(p.id, p.version, {
    status: "pending_approval",
    submitted_hash: contentHash(p),
    submitted_by: p.intake.salesperson_name,
    review_note: null,
    last_error: null,
  });
  if (!saved) throw await run.fail(conflict());
  await run.succeed(`Submitted for approval by ${p.intake.salesperson_name}`, { content_hash: saved.submitted_hash });
  return saved;
}

export async function decide(id: string, body: Record<string, unknown>, user: User, drill: DrillStep | null) {
  if (user.role !== "manager") throw new AppError("not_manager", "Only a manager can approve or request changes.", 403, { step: "approval" });
  const store = getStore();
  const p = await loadFor(store, id, user);
  checkVersion(p, body.expected_version);
  const decision = body.decision === "approve" ? "approve" : body.decision === "request_changes" ? "request_changes" : null;
  if (!decision) throw new AppError("invalid_decision", "Choose approve or request changes.", 422);

  const run = await Run.start(store, p.id, decision === "approve" ? "approve" : "request_changes", user.email, drill);
  try {
    run.at("approval");
    maybeDrill(drill, "approval");
    const approver = user.name;
    const note = typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 2000) : null;
    if (p.status !== "pending_approval") throw new AppError("bad_state", "This proposal isn't waiting for approval.", 409);

    if (p.created_by === user.email) throw new AppError("self_approval", "You wrote this proposal, so someone else has to approve it.", 403);

    // The text must be exactly what was submitted. Nothing can slip in between submit and approve.
    const hash = contentHash(p);
    if (hash !== p.submitted_hash) throw new AppError("content_changed", "The proposal changed after it was submitted. It needs resubmitting.", 409);

    if (decision === "request_changes") {
      if (!note) throw new AppError("note_required", "Say what needs changing.", 422, { fields: { note: "Required" } });
      const saved = await store.updateProposal(p.id, p.version, { status: "changes_requested", review_note: note, submitted_hash: null });
      if (!saved) throw conflict();
      await run.succeed(`Changes requested by ${approver}: ${note}`);
      return saved;
    }

    const problems = blockingIssues(p).map((i) => i.message);
    if (problems.length) {
      throw new AppError("not_ready", `This can't be approved yet: ${problems.join(" ")} Request changes so it can be fixed.`, 422);
    }

    const saved = await store.updateProposal(p.id, p.version, {
      status: "approved",
      approval: { approved_by: approver, approved_at: new Date().toISOString(), approved_hash: hash, note },
      history: keep(p, "approved", approver),
      review_note: note,
      last_error: null,
    });
    if (!saved) throw conflict();
    await run.succeed(`Approved by ${approver}`, { approved_hash: hash });
    return saved;
  } catch (e) {
    throw await run.fail(e, e instanceof AppError && e.status < 500 ? null : p);
  }
}

// ---------------------------------------------------------------- delivery

export async function send(id: string, body: Record<string, unknown>, user: User, drill: DrillStep | null) {
  const store = getStore();
  const p = await loadFor(store, id, user);
  checkVersion(p, body.expected_version);

  if (p.status === "sent" || p.status === "exported") return { proposal: p, already: true };
  if (p.status === "sending" && !isStuck(p)) throw new AppError("busy", "This proposal is being delivered right now. Wait a moment and reload.", 409);
  if (p.status === "sending" || p.status === "needs_checking") {
    // A send that never finished may still have reached the client. Never repeat it unasked.
    if (p.status === "sending") await store.updateProposal(p.id, p.version, { status: "needs_checking" });
    throw new AppError("needs_checking", "It isn't known whether the client got the last email, so it won't be sent again automatically. A manager needs to check and decide.", 409, { step: "email" });
  }
  if (p.status !== "approved") {
    throw new AppError("not_approved", "This proposal hasn't been approved, so it can't be sent to the client.", 403, { step: "approval" });
  }
  if (!p.approval || contentHash(p) !== p.approval.approved_hash) {
    throw new AppError("approval_mismatch", "The content no longer matches what was approved. It needs approving again.", 409, { step: "approval" });
  }
  if (!isValidEmail(p.intake.client_email)) throw new AppError("no_recipient", "The client email is missing or invalid.", 422);

  // Sending the same proposal to a client again is allowed, but only on purpose.
  const earlier = sentBefore(await store.listProposals(1000), p);
  if (earlier.length && body.confirm_repeat !== true) {
    const last = earlier[0];
    const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" }).format(new Date(last.delivery!.delivered_at));
    throw new AppError(
      "sent_before",
      `You have already sent this client this proposal. "${proposalTitle(last.intake)}" went to ${last.delivery!.to} on ${date}${earlier.length > 1 ? ` (${earlier.length} times in total)` : ""}. Send it again?`,
      409,
      { step: "email" },
    );
  }

  // Before anything is locked or written: no usable address, no send.
  const base = publicBaseUrl();

  const run = await Run.start(store, p.id, "send", user.email, drill);
  let current = p;
  let delivered = false;
  let lockedByUs = false;
  try {
    run.at("lock");
    const locked = await store.updateProposal(p.id, p.version, { status: "sending", last_error: null });
    if (!locked) throw conflict();
    current = locked;
    lockedByUs = true;

    run.at("document");
    maybeDrill(drill, "document");
    const markdown = proposalMarkdown(current);
    const problems = blockingIssues(current).map((i) => i.message);
    if (problems.length) {
      throw new AppError("document_invalid", `The final document failed its checks, so nothing was sent. ${problems.join(" ")} Edit the proposal and get it approved again.`, 422, { detail: problems.join("; ") });
    }
    const hash = contentHash(current);
    const withDoc = await store.updateProposal(current.id, current.version, {
      final_document: { markdown, content_hash: hash, created_at: new Date().toISOString() },
    });
    if (!withDoc) throw conflict();
    current = withDoc;
    const url = `${base}/p/${current.public_token}`;
    const mode = emailMode();
    const attachment = mode === "email" ? await clientPdf(current) : null;
    const { subject, body: emailBody } = renderClientEmail(current.intake, url, !!attachment);

    run.at("email");
    maybeDrill(drill, "email");
    if (drill === "timeout") throw new AppError("email_unsure", "Failure drill: the email service gave no answer, so it isn't known whether the client got it.", 502, { step: "email" });
    let messageId: string | null = null;
    const redirect = attachment ? await emailRedirect(store) : null;
    const recipient = redirect ?? current.intake.client_email!;
    if (attachment) {
      messageId = (await sendEmail({ to: recipient, subject, body: emailBody, idempotencyKey: `proposal-${current.id}-${hash.slice(0, 32)}-${current.send_attempt ?? 0}`, attachment })).id;
      delivered = true;
      // Written down straight away, in case saving the record below fails.
      await run.record("info", `The email service accepted it for ${recipient} (message ${messageId})`).catch((e) => console.error("[send] could not log acceptance:", e));
    }

    run.at("record");
    maybeDrill(drill, "record");
    const done = await store.updateProposal(current.id, current.version, {
      status: mode === "email" ? "sent" : "exported",
      history: keep(current, "sent", user.name),
      delivery: { mode, to: current.intake.client_email!, redirected_to: redirect, subject, body: emailBody, public_url: url, message_id: messageId, delivered_at: new Date().toISOString() },
      last_error: null,
    });
    if (!done) throw conflict();
    const logProblem = await run.succeed(
      (earlier.length ? "Sent this proposal again, after a warning. " : "") + (mode === "email" ? `Emailed to ${recipient}${redirect ? ` instead of ${current.intake.client_email} (test setup)` : ""} (message ${messageId})` : `Final document published; email prepared for manual sending`),
      { mode, message_id: messageId, url },
    );
    return { proposal: done, already: false, log_warning: logProblem };
  } catch (e) {
    // Nothing went out: undo the lock so it can be retried. It went out, or might have: a person decides.
    const unsure = delivered || (e instanceof AppError && e.code === "email_unsure");
    if (lockedByUs) {
      try {
        const fresh = await store.getProposal(p.id);
        if (fresh && fresh.status === "sending") await store.updateProposal(fresh.id, fresh.version, { status: unsure ? "needs_checking" : "approved" });
      } catch (err) {
        // It stays "sending", which is treated as needing a check once it goes stale.
        console.error("[send] could not release lock:", err);
      }
    }
    if (delivered && e instanceof AppError) {
      e.message = `The email WAS accepted for delivery, but recording it failed. Don't send it again. A manager should mark it as arrived. (${e.message})`;
    } else if (!unsure && lockedByUs && e instanceof AppError) {
      e.message += " Nothing was sent and it's still approved, so it's safe to send again once this is fixed.";
    }
    throw await run.fail(e, p);
  }
}

/** A manager's answer to "did the client get it?". The only way out of an unclear send. */
export async function resolveSend(id: string, body: Record<string, unknown>, user: User) {
  if (user.role !== "manager") throw new AppError("not_manager", "Only a manager can decide what happened to an unclear send.", 403);
  const store = getStore();
  const p = await loadFor(store, id, user);
  checkVersion(p, body.expected_version);
  if (!(p.status === "needs_checking" || (p.status === "sending" && isStuck(p)))) {
    throw new AppError("bad_state", "This proposal isn't waiting for a delivery check.", 409);
  }
  const outcome = body.outcome === "arrived" || body.outcome === "send_again" ? body.outcome : null;
  if (!outcome) throw new AppError("invalid_outcome", "Say whether it arrived or should be sent again.", 422);

  let patch: Partial<Proposal>;
  if (outcome === "send_again") {
    patch = { status: "approved", send_attempt: (p.send_attempt ?? 0) + 1, last_error: null };
  } else {
    if (!p.final_document) throw new AppError("never_sent", "The final document was never created, so the email can't have gone. Choose send again.", 409);
    const mode = emailMode();
    const url = `${publicBaseUrl()}/p/${p.public_token}`;
    const { subject, body: emailBody } = renderClientEmail(p.intake, url, mode === "email");
    patch = {
      status: mode === "email" ? "sent" : "exported",
      history: keep(p, "sent", user.name),
      delivery: { mode, to: p.intake.client_email!, redirected_to: mode === "email" ? await emailRedirect(store) : null, subject, body: emailBody, public_url: url, message_id: null, delivered_at: new Date().toISOString(), confirmed_by: user.name },
      last_error: null,
    };
  }

  const run = await Run.start(store, p.id, "resolve_send", user.email);
  const saved = await store.updateProposal(p.id, p.version, patch);
  if (!saved) throw await run.fail(conflict());
  await run.succeed(outcome === "arrived" ? `${user.name} confirmed the client received it` : `${user.name} checked and allowed it to be sent again`);
  return saved;
}

/** Turns the client link off. It can't recall an email or a downloaded PDF. */
export async function revokeLink(id: string, body: Record<string, unknown>, user: User) {
  if (user.role !== "manager") throw new AppError("not_manager", "Only a manager can turn off a client link.", 403);
  const store = getStore();
  const p = await loadFor(store, id, user);
  checkVersion(p, body.expected_version);
  if (!CLIENT_VISIBLE.includes(p.status)) throw new AppError("bad_state", "This proposal has no client link to turn off.", 409);
  if (p.revoked) return p;
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";
  if (!reason) throw new AppError("reason_required", "Say why the link is being turned off.", 422, { fields: { reason: "Required" } });

  const run = await Run.start(store, p.id, "revoke_link", user.email);
  const saved = await store.updateProposal(p.id, p.version, { revoked: { at: new Date().toISOString(), by: user.name, reason } });
  if (!saved) throw await run.fail(conflict());
  await run.succeed(`${user.name} turned off the client link: ${reason}`);
  return saved;
}

/** Proposals that were never sent can be deleted by the salesperson who made them. Sent ones are the record of what a client received. */
export async function deleteProposal(id: string, body: Record<string, unknown>, user: User) {
  requireSalesperson(user);
  const store = getStore();
  const p = await loadFor(store, id, user);
  if (!DELETABLE.includes(p.status)) {
    throw new AppError(
      "bad_state",
      p.status === "sent" || p.status === "exported"
        ? "This proposal has been sent, so it stays as the record of what the client received."
        : "Only a draft that hasn't been submitted can be deleted. Wait for the manager's decision, or ask them to request changes.",
      409,
    );
  }
  checkVersion(p, body.expected_version);
  const run = await Run.start(store, p.id, "delete_draft", user.email);
  // The same intake can then be started again. The row and its activity log are kept.
  const saved = await store.updateProposal(p.id, p.version, { deleted: { at: new Date().toISOString(), by: user.name }, fingerprint: `deleted-${p.id}` });
  if (!saved) throw await run.fail(conflict());
  await run.succeed(`${user.name} deleted the draft "${proposalTitle(p.intake)}"`);
  return { deleted: true };
}

export async function getProposalWithEvents(id: string, user: User) {
  const store = getStore();
  let p = await loadFor(store, id, user);
  if (p.status === "generating" && isStuck(p)) {
    await markGenerationFailed(store, id);
    p = await loadFor(store, id, user);
  }
  const events = await store.listEvents(id);
  return { proposal: p, events, store: store.kind };
}

export async function getProposalFor(id: string, user: User) {
  return loadFor(getStore(), id, user);
}

export async function listProposals(user: User) {
  return (await getStore().listProposals()).filter((p) => !p.deleted && canSee(user, p));
}

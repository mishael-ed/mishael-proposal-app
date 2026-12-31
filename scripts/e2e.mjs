// End-to-end check of the seven brief scenarios plus role access. Run after `npm run build`:
//   npm run test:e2e
// It starts its own server with throwaway accounts, canned AI, no email and local file storage,
// so it never touches the real database or spends anything. Failure cases print the run id.
import { spawn } from "node:child_process";
import { makeUser } from "./make-user.mjs";

const PORT = 3456;
const BASE = `http://localhost:${PORT}`;
const pw = "e2e-password";
const SALES = "sales@example.com";
const OTHER = "other.sales@example.com";
const MANAGER = "manager@example.com";

const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], {
  stdio: "ignore",
  env: {
    ...process.env,
    APP_USERS: JSON.stringify([
      makeUser(SALES, "Sam Sales", "salesperson", pw),
      makeUser(OTHER, "Olu Other", "salesperson", pw),
      makeUser(MANAGER, "Mary Manager", "manager", pw),
    ]),
    SESSION_SECRET: "e2e-secret",
    AI_FAKE: "1",
    FAILURE_DRILLS: "on",
    RATE_LIMIT_SCALE: "20",
    // Empty values override .env.local, so real services are never used.
    SUPABASE_URL: "",
    SUPABASE_SERVICE_ROLE_KEY: "",
    PUBLIC_BASE_URL: "https://proposals.example.test", EMAIL_REDIRECT_TO: "inbox@example.com", RESEND_API_KEY: "",
    ANTHROPIC_API_KEY: "",
  },
});
process.on("exit", () => server.kill());
for (let i = 0; i < 60; i++) {
  try { await fetch(`${BASE}/login`); break; } catch { await new Promise((r) => setTimeout(r, 500)); }
}

const tag = `e2e-${Date.now()}`; // makes each test run's intake unique
let cookie = "";
const jars = {};
const as = (who) => (cookie = jars[who] ?? "");
const results = [];

async function call(method, path, body) {
  // These tests send to one client over and over, so they confirm the repeat warning.
  if (path.endsWith("/send") && body && !("confirm_repeat" in body)) body = { ...body, confirm_repeat: true };
  const res = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual",
  });
  const setCookie = res.headers.get("set-cookie");
  if (setCookie) cookie = setCookie.split(";")[0];
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* html */ }
  return { status: res.status, json, text };
}

function check(name, ok, evidence = "") {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${evidence ? `  [${evidence}]` : ""}`);
}

const intake = (over = {}) => ({
  client_name: "Amara Okafor",
  client_email: "amara.okafor@example.com",
  company_name: `Brightpath Logistics ${tag}`,
  date_of_call: "2026-12-22",
  salesperson_name: "Mishael Edegwa",
  client_needs_summary: "Dispatch re-types delivery orders from emails into the TMS by hand.",
  project_scope: "Automate order intake from the shared inbox into draft TMS shipments with a review queue.",
  goals_and_objectives: "Cut manual order entry time by at least 70%.",
  recommended_services: "Extraction workflow; validation and exceptions queue; TMS integration; training.",
  proposed_timeline: "6 weeks",
  estimated_pricing: "$14,500 fixed fee",
  ...over,
});
const ver = (p) => ({ expected_version: p.version });

// ---- access control
check("unauthenticated API call is refused", (await call("GET", "/api/proposals")).status === 401);
check("wrong password refused", (await call("POST", "/api/login", { email: SALES, password: "nope" })).status === 401);
check("unknown email refused with the same message", (await call("POST", "/api/login", { email: "who@example.com", password: pw })).json.error.code === "bad_login");
for (const who of [SALES, OTHER, MANAGER]) {
  cookie = "";
  const res = await call("POST", "/api/login", { email: who, password: pw });
  jars[who] = cookie;
  check(`${who} signs in`, res.status === 200);
}
as(SALES);
check("test server is isolated (file storage, no email)", await call("GET", "/api/status").then((x) => x.json.storage === "file" && x.json.email === "export"));
if (!results.at(-1).ok) process.exit(1);

// ---- test-email redirect: only a manager can change it
const setRedirect = (to) => call("PUT", "/api/settings/email-redirect", { to });
const redirectNow = async () => (await call("GET", "/api/status")).json.email_redirect;
check("redirect: salesperson can't change it", (await setRedirect("someone@example.com")).status === 403);
as(MANAGER);
check("redirect: a bad address is refused", (await setRedirect("nope")).status === 422);
check("redirect: manager changes it and it sticks", (await setRedirect("boss-inbox@example.com")).status === 200 && (await redirectNow()) === "boss-inbox@example.com");
as(SALES);

// ---- 1. normal generation + rerun safety
let r = await call("POST", "/api/proposals", { intake: intake() });
let p = r.json?.proposal;
check("1. complete intake generates a structured draft", r.status === 201 && p.status === "draft" && p.sections.length === 7, `id ${p?.id}`);
check("1. no gaps in a complete proposal", p && !JSON.stringify(p.sections).includes("NEEDS INPUT"));
r = await call("POST", "/api/proposals", { intake: intake() });
check("rerun: same input returns the same proposal, no duplicate", r.status === 200 && r.json.existing === true && r.json.proposal.id === p.id);
const twin = intake({ company_name: `Twin Co ${tag}` });
const [a, b] = await Promise.all([call("POST", "/api/proposals", { intake: twin }), call("POST", "/api/proposals", { intake: twin })]);
check("rerun: two simultaneous identical submits create one proposal", a.json?.proposal?.id && a.json.proposal.id === b.json?.proposal?.id);

// ---- 2. missing information
r = await call("POST", "/api/proposals", { intake: intake({ project_scope: "", client_needs_summary: "TBD" }) });
check("2. missing core facts: generation refused with field errors", r.status === 422 && r.json.error.fields.project_scope && r.json.error.fields.client_needs_summary);
r = await call("POST", "/api/proposals", { intake: intake({ project_scope: "jkl", client_needs_summary: "asdf" }) });
check("2. random letters: generation refused before any AI call", r.status === 422 && r.json.error.fields.project_scope && r.json.error.fields.client_needs_summary);
r = await call("POST", "/api/proposals", { intake: intake({ client_name: "", goals_and_objectives: "", recommended_services: "" }) });
check("2. no client name, goals or services: no draft, so no AI call is spent", r.status === 422 && r.json.error.fields.client_name && r.json.error.fields.goals_and_objectives && r.json.error.fields.recommended_services);
r = await call("POST", "/api/proposals", { intake: intake({ company_name: `Greenleaf ${tag}`, client_email: "", estimated_pricing: "", proposed_timeline: "tbc" }) });
const gappy = r.json?.proposal;
const gapText = JSON.stringify(gappy?.sections ?? []);
check("2. missing optional facts: gaps are marked, not invented", r.status === 201 && gapText.includes("NEEDS INPUT: Estimated pricing") && gapText.includes("NEEDS INPUT: Proposed timeline") && !/\$0/.test(gapText));
r = await call("POST", `/api/proposals/${gappy.id}/submit`, ver(gappy));
check("2. a proposal with gaps can't be submitted for approval", r.status === 422 && /Resolve/.test(r.json.error.message));
r = await call("POST", "/api/proposals", { intake: intake({ company_name: `Bad ${tag}`, client_email: "not-an-email", date_of_call: "2026-13-45" }) });
check("2. bad email and impossible date rejected", r.status === 422 && r.json.error.fields.client_email && r.json.error.fields.date_of_call);

// ---- scanning a photo or PDF
const scan = async (bytes, name) => { const body = new FormData(); body.append("file", new Blob([bytes]), name); const res = await fetch(`${BASE}/api/ocr`, { method: "POST", headers: { Cookie: cookie }, body }); return { status: res.status, json: await res.json() }; };
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 0]);
r = await scan(png, "notes.png");
check("scan: a photo returns its text", r.status === 200 && /image\/png/.test(r.json.text), `HTTP ${r.status}`);
r = await scan(new TextEncoder().encode("plain words"), "notes.pdf");
check("scan: a file that only claims to be a PDF is refused", r.status === 422);
r = await scan(new Uint8Array(4 * 1024 * 1024 + 1), "big.png");
check("scan: an oversized file is refused", r.status === 413);
as(MANAGER);
check("scan: a manager can't use it", (await scan(png, "notes.png")).status === 403);
as(SALES);

// ---- adding information to an existing draft: one step saves it and updates what it affects
const base_ = (await call("POST", "/api/proposals", { intake: intake({ company_name: `Notes ${tag}` }) })).json.proposal;
const add = (text, q, extra = {}) => call("POST", `/api/proposals/${base_.id}/material`, { text, ...ver(q), ...extra });
r = await add("They also want training for the night shift.", base_, { drill: "ai" });
let now_ = (await call("GET", `/api/proposals/${base_.id}`)).json.proposal;
check("update: if the AI fails, nothing is saved", r.status >= 500 && now_.supporting_material === null && JSON.stringify(now_.sections) === JSON.stringify(base_.sections), `HTTP ${r.status}`);
r = await add("They also want training for the night shift.", now_);
const noted = r.json?.proposal;
const changedKeys = (noted?.sections ?? []).filter((s, i) => s.content !== base_.sections[i].content).map((s) => s.key);
check("update: only the affected section changes, and can be undone", r.status === 200 && changedKeys.join() === "project_scope" && /night shift/.test(noted.sections[1].content) && noted.sections[1].previous_content === base_.sections[1].content && r.json.changed.join() === "Project Scope", `HTTP ${r.status} ${changedKeys}`);
check("update: the information is kept with the proposal", /night shift/.test(noted.supporting_material));
check("update: a stale page is refused", (await add("Another note.", base_)).status === 409);
check("update: an empty note is refused", (await add("  ", noted)).status === 422);
const again = await add("They also want training for the night shift.", noted);
check("update: text already saved can still be applied, without saving it twice", again.status === 200 && again.json.proposal.supporting_material === noted.supporting_material, `HTTP ${again.status}`);
const undated = (await call("POST", "/api/proposals", { intake: intake({ company_name: `Undated ${tag}`, date_of_call: "" }) })).json.proposal;
const dated = await call("PATCH", `/api/proposals/${undated.id}/terms`, { date_of_call: "2026-12-20", ...ver(undated) });
check("date: a missing date of call can be filled in afterwards", dated.status === 200 && dated.json.proposal.intake.date_of_call === "2026-12-20" && JSON.stringify(dated.json.proposal.sections) === JSON.stringify(undated.sections), `HTTP ${dated.status}`);
check("date: a future date is refused", (await call("PATCH", `/api/proposals/${undated.id}/terms`, { date_of_call: "2030-01-01", ...ver(dated.json.proposal) })).status === 422);
r = await add("On the phone we said $9,999.", again.json.proposal);
check("update: an amount that isn't clearly the new price is asked about", r.status === 200 && r.json.proposal.open_questions.some((q) => /9,999/.test(q)));
check("update: the price section is untouched", r.json.proposal.sections[5].content === base_.sections[5].content);
as(MANAGER);
check("update: a manager can't", (await add("x y z", r.json.proposal)).status === 403);
as(SALES);

// ---- details in new information go straight into the empty fields
const bare = (await call("POST", "/api/proposals", { intake: intake({ company_name: `Bare ${tag}`, estimated_pricing: "", proposed_timeline: "" }) })).json.proposal;
r = await call("POST", `/api/proposals/${bare.id}/material`, { text: "We agreed $4,000 fixed fee, in 6 weeks.", ...ver(bare) });
const full = r.json?.proposal;
check("fill: price and timeline go into the fields, word for word", full?.intake.estimated_pricing === "$4,000 fixed fee" && full.intake.proposed_timeline === "6 weeks", `HTTP ${r.status} ${JSON.stringify(r.json?.filled)}`);
check("fill: their sections are rewritten from the fields, gaps gone", full && full.sections[5].content.includes("$4,000 fixed fee") && full.sections[4].content.includes("6 weeks") && !full.sections.slice(4, 6).some((s) => s.content.includes("NEEDS INPUT")));
check("fill: what was filled is reported", r.json.filled.length === 2 && r.json.skipped.length === 0);
r = await call("POST", `/api/proposals/${bare.id}/material`, { text: "Correction: it is $5,000 fixed fee, in 8 weeks.", ...ver(full) });
const newer = r.json?.proposal;
check("newest wins: a correction replaces the price and timeline", newer?.intake.estimated_pricing === "$5,000 fixed fee" && newer.intake.proposed_timeline === "8 weeks" && newer.sections[5].content.includes("$5,000") && newer.sections[4].content.includes("8 weeks"), `HTTP ${r.status}`);
check("newest wins: what it was before is reported, and no question is raised about it", r.json.filled.some((f) => f.value === "$5,000 fixed fee" && f.was === "$4,000 fixed fee") && !newer.open_questions.some((q) => /price field/.test(q)));
r = await call("POST", `/api/proposals/${bare.id}/material`, { text: "Training is wanted too.", ...ver(newer) });
check("newest wins: text that says nothing about them leaves them alone", r.status === 200 && r.json.filled.length === 0 && r.json.proposal.intake.estimated_pricing === "$5,000 fixed fee");

// ---- 3. supporting material
r = await call("POST", "/api/proposals", { intake: intake({ company_name: `Harbor ${tag}` }), supporting_material: "Call notes: they use Shopify; 60% of tickets are order status." });
check("3. supporting material is accepted and its use reported", r.status === 201 && r.json.proposal.material_notes.length > 0, r.json?.proposal?.material_notes?.[0]?.slice(0, 60));
r = await call("POST", "/api/proposals", { intake: intake({ company_name: `Huge ${tag}` }), supporting_material: "x".repeat(40_001) });
check("3. oversized material refused, not silently truncated", r.status === 422 && r.json.error.fields.supporting_material);

// ---- 4. section regeneration
const before = p.sections;
r = await call("POST", `/api/proposals/${p.id}/sections/project_scope`, { action: "regenerate", instruction: "make it shorter", ...ver(p) });
p = r.json?.proposal;
const changed = p?.sections.filter((s, i) => s.content !== before[i].content).map((s) => s.key);
check("4. regenerating one section changes only that section", r.status === 200 && changed.length === 1 && changed[0] === "project_scope", `changed: ${changed}`);
r = await call("POST", `/api/proposals/${p.id}/sections/pricing`, { action: "regenerate", ...ver(p) });
check("4. pricing can't be AI-regenerated (it comes from the intake)", r.status === 422);
r = await call("PATCH", `/api/proposals/${p.id}/sections/pricing`, { content: "Free of charge", ...ver(p) });
check("price: the section text can't be typed over", r.status === 422 && r.json.error.code === "use_field");
r = await call("PATCH", `/api/proposals/${p.id}/terms`, { estimated_pricing: "-$500", ...ver(p) });
check("price: a negative amount is refused and nothing changes", r.status === 422 && !!r.json.error.fields.estimated_pricing);
r = await call("PATCH", `/api/proposals/${p.id}/terms`, { estimated_pricing: "$15,000 fixed fee", ...ver(p) });
p = r.json.proposal;
check("price: a valid change rewrites the section from the field", r.status === 200 && p.intake.estimated_pricing === "$15,000 fixed fee" && p.sections.find((s) => s.key === "pricing").content.includes("$15,000 fixed fee"));
r = await call("PATCH", `/api/proposals/${p.id}/sections/introduction`, { content: "Edited", expected_version: p.version - 1 });
check("4. a stale edit is refused, nothing overwritten", r.status === 409);
r = await call("PATCH", `/api/proposals/${p.id}/sections/introduction`, { content: "Thank you for speaking with us. We understand the manual order entry problem well.", ...ver(p) });
p = r.json.proposal;
check("4. manual edit saved and previous version kept for undo", r.status === 200 && p.sections[0].edited_by_human && p.sections[0].previous_content);

// ---- money and promises typed by hand need confirming, then clear
const kept = p.sections[0].content;
r = await call("PATCH", `/api/proposals/${p.id}/sections/introduction`, { content: `${kept}\n\nWe add a full refund guarantee and extra support for five thousand dollars.`, ...ver(p) });
p = r.json.proposal;
check("review: a typed amount and promise are flagged", p.sections[0].warnings.length === 3, p.sections[0].warnings.join(" | ").slice(0, 120));
r = await call("POST", `/api/proposals/${p.id}/submit`, ver(p));
check("review: ...and block submission until confirmed", r.status === 422 && /to check/.test(r.json.error.message));
r = await call("PATCH", `/api/proposals/${p.id}/sections/introduction`, { content: kept, ...ver(p) });
p = r.json.proposal;

// ---- 5. human approval
r = await call("POST", `/api/proposals/${p.id}/send`, ver(p));
check("5. sending a draft is refused", r.status === 403 && r.json.error.code === "not_approved");
const token = p.public_token;
check("5. client link is 404 before approval", (await call("GET", `/p/${token}`)).status === 404);
r = await call("POST", `/api/proposals/${p.id}/submit`, ver(p));
p = r.json.proposal;
check("5. submitted for approval", p.status === "pending_approval");
const decision = (over = {}) => ({ decision: "approve", ...ver(p), ...over });
r = await call("POST", `/api/proposals/${p.id}/decision`, decision());
check("5. salesperson can't approve", r.status === 403 && r.json.error.code === "not_manager");
as(OTHER);
check("roles: another salesperson can't open it", (await call("GET", `/api/proposals/${p.id}`)).status === 404);
check("roles: another salesperson doesn't see it in the log", (await call("GET", "/api/proposals")).json.proposals.every((x) => x.id !== p.id));
check("roles: another salesperson can't send or export it", (await call("POST", `/api/proposals/${p.id}/send`, ver(p))).status === 404 && (await call("GET", `/api/proposals/${p.id}/export`)).status === 404);
as(MANAGER);
check("roles: manager sees it waiting", (await call("GET", "/api/proposals")).json.proposals.some((x) => x.id === p.id && x.status === "pending_approval"));
check("roles: manager can't create a proposal", (await call("POST", "/api/proposals", { intake: intake() })).status === 403);
check("roles: manager can't edit the content", (await call("PATCH", `/api/proposals/${p.id}/sections/introduction`, { content: "Manager rewrite", ...ver(p) })).status === 403);
r = await call("POST", `/api/proposals/${p.id}/decision`, decision({ drill: "approval" }));
check("7. approval failure is surfaced with step and run id", r.status === 500 && r.json.error.step === "approval" && r.json.error.run_id, `run ${r.json?.error?.run_id}`);
p = (await call("GET", `/api/proposals/${p.id}`)).json.proposal;
r = await call("POST", `/api/proposals/${p.id}/decision`, decision({ decision: "request_changes" }));
check("5. requesting changes needs a note", r.status === 422);
r = await call("POST", `/api/proposals/${p.id}/decision`, decision({ decision: "request_changes", note: "Tighten the intro" }));
p = r.json.proposal;
check("5. manager requests changes", r.status === 200 && p.status === "changes_requested" && p.review_note === "Tighten the intro");
as(SALES);
p = (await call("POST", `/api/proposals/${p.id}/submit`, ver(p))).json.proposal;
as(MANAGER);
r = await call("POST", `/api/proposals/${p.id}/decision`, decision({ note: "Looks good" }));
p = r.json.proposal;
check("5. manager approves; name comes from the account", r.status === 200 && p.status === "approved" && p.approval.approved_by === "Mary Manager");
as(SALES);
check("the salesperson name comes from the account, not the form", p.intake.salesperson_name === "Sam Sales");
r = await call("PATCH", `/api/proposals/${p.id}/sections/deliverables`, { content: p.sections[3].content + "\n- A sneaky late addition", ...ver(p) });
p = r.json.proposal;
check("5. editing after approval cancels the approval", p.status === "draft" && p.approval === null);
r = await call("POST", `/api/proposals/${p.id}/send`, ver(p));
check("5. ...so it can't be sent", r.status === 403);
p = (await call("POST", `/api/proposals/${p.id}/submit`, ver(p))).json.proposal;
as(MANAGER);
p = (await call("POST", `/api/proposals/${p.id}/decision`, decision())).json.proposal;
as(SALES);

// ---- 7. failure handling during delivery
for (const step of ["document", "email"]) {
  r = await call("POST", `/api/proposals/${p.id}/send`, { drill: step, ...ver(p) });
  p = (await call("GET", `/api/proposals/${p.id}`)).json.proposal;
  check(`7. ${step} failure: clear error, nothing sent, back to approved`, r.json.error?.step === step && p.status === "approved" && p.last_error?.step === step && !p.delivery, `run ${r.json?.error?.run_id}`);
}
r = await call("POST", `/api/proposals/${p.id}/send`, { drill: "logging", ...ver(p) });
p = (await call("GET", `/api/proposals/${p.id}`)).json.proposal;
check("7. log unavailable: delivery refused before anything happens", r.status === 503 && r.json.error.code === "logging_failed" && p.status === "approved", `run ${r.json?.error?.run_id}`);
const events = (await call("GET", `/api/proposals/${p.id}`)).json.events;
check("7. failures are in the activity log with the failing step", events.some((e) => e.status === "failed" && e.step === "email") && events.some((e) => e.status === "failed" && e.step === "document"));

// ---- 6. delivery + logging, with concurrency
const [s1, s2] = await Promise.all([call("POST", `/api/proposals/${p.id}/send`, ver(p)), call("POST", `/api/proposals/${p.id}/send`, ver(p))]);
const okCount = [s1, s2].filter((x) => x.status === 200 && !x.json.already).length;
check("6. two simultaneous sends deliver exactly once", okCount === 1 && [s1, s2].every((x) => x.status !== 429), `statuses ${s1.status}/${s2.status}`);
p = (await call("GET", `/api/proposals/${p.id}`)).json.proposal;
check("6. approved proposal delivered and recorded", ["sent", "exported"].includes(p.status) && p.delivery?.to === "amara.okafor@example.com" && p.final_document);
r = await call("POST", `/api/proposals/${p.id}/send`, ver(p));
check("6. sending again does nothing (already delivered)", r.status === 200 && r.json.already === true);
cookie = "";
const pub = await call("GET", `/p/${token}`); // the client, signed out
as(SALES);
check("6. client link shows the approved document", pub.status === 200 && pub.text.includes("Brightpath Logistics") && !pub.text.includes("DRAFT"));
const list = (await call("GET", "/api/proposals")).json.proposals;
check("6. proposal appears in the central log", list.some((x) => x.id === p.id && x.approval?.approved_by === "Mary Manager"));
cookie = "";
const clientPdf = await fetch(`${BASE}/p/${token}/pdf`);
const pdfHead = Buffer.from(await clientPdf.arrayBuffer()).subarray(0, 5).toString();
check("6. client can download the approved PDF without signing in", clientPdf.status === 200 && pdfHead === "%PDF-" && /brightpath.*\.pdf/.test(clientPdf.headers.get("content-disposition")));
const [pdfA, pdfB] = [await (await fetch(`${BASE}/p/${token}/pdf`)).arrayBuffer(), await (await new Promise((r) => setTimeout(r, 1100)).then(() => fetch(`${BASE}/p/${token}/pdf`))).arrayBuffer()];
check("6. the PDF is identical each time, so a retried email is accepted", Buffer.from(pdfA).equals(Buffer.from(pdfB)));
check("6. no PDF for an unknown link", (await fetch(`${BASE}/p/${"x".repeat(32)}/pdf`)).status === 404);
as(SALES);
const draftPdf = await fetch(`${BASE}/api/proposals/${gappy.id}/export?format=pdf`, { headers: { Cookie: cookie } });
check("6. unapproved PDF is named DRAFT", draftPdf.status === 200 && /DRAFT\.pdf/.test(draftPdf.headers.get("content-disposition")));
const md = await call("GET", `/api/proposals/${p.id}/export?format=md`);
check("6. export is the final approved document", md.status === 200 && md.text.startsWith("# Proposal for") && !md.text.includes("DRAFT"));
const draftMd = await call("GET", `/api/proposals/${gappy.id}/export?format=md`);
check("6. unapproved export is stamped DRAFT", draftMd.text.includes("DRAFT. NOT APPROVED"));

// ---- 7. AI failure + retry
r = await call("POST", "/api/proposals", { intake: intake({ company_name: `Flaky ${tag}` }), drill: "ai" });
const flakyId = r.json?.error?.proposal_id;
let flaky = (await call("GET", `/api/proposals/${flakyId}`)).json?.proposal;
check("7. AI failure: proposal marked failed with the step and run id", r.status >= 500 && flaky?.status === "generation_failed" && flaky.last_error?.step === "ai", `run ${r.json?.error?.run_id}`);
r = await call("POST", `/api/proposals/${flakyId}/generate`, ver(flaky));
check("7. retry after AI failure produces the draft, same record", r.status === 200 && r.json.proposal.status === "draft" && r.json.proposal.id === flakyId);

// ---- phase 2: helpers
async function approvedProposal(name) {
  as(SALES);
  let x = (await call("POST", "/api/proposals", { intake: intake({ company_name: `${name} ${tag}` }) })).json.proposal;
  x = (await call("POST", `/api/proposals/${x.id}/submit`, ver(x))).json.proposal;
  as(MANAGER);
  x = (await call("POST", `/api/proposals/${x.id}/decision`, { decision: "approve", ...ver(x) })).json.proposal;
  as(SALES);
  return x;
}
const reload = async (x) => (await call("GET", `/api/proposals/${x.id}`)).json.proposal;

// ---- sending the same proposal to a client again asks first
const repeat = await approvedProposal("Repeat");
r = await call("POST", `/api/proposals/${repeat.id}/send`, { ...ver(repeat), confirm_repeat: false });
check("repeat: the same proposal again gets a warning", r.status === 409 && r.json.error.code === "sent_before", r.json?.error?.code);
check("repeat: nothing is sent without confirming", (await reload(repeat)).status === "approved");
r = await call("POST", `/api/proposals/${repeat.id}/send`, { ...ver(repeat), confirm_repeat: true });
check("repeat: confirmed, it sends", r.status === 200, r.status);
const fresh = (await call("POST", "/api/proposals", { intake: intake({ company_name: `Repeat ${tag}`, project_scope: `A driver rota planner for the depot, separate piece of work ${tag}.` }) })).json.proposal;
r = await call("POST", `/api/proposals/${fresh.id}/submit`, ver(fresh));
as(MANAGER);
r = await call("POST", `/api/proposals/${fresh.id}/decision`, { decision: "approve", ...ver(r.json.proposal) });
as(SALES);
r = await call("POST", `/api/proposals/${fresh.id}/send`, { ...ver(r.json.proposal), confirm_repeat: false });
check("repeat: different work for the same client sends without a warning", r.status === 200, r.json?.error?.code ?? r.status);

// ---- deleting a proposal that was never sent
const delIntake = intake({ company_name: `Delete ${tag}` });
let del = (await call("POST", "/api/proposals", { intake: delIntake })).json.proposal;
as(MANAGER);
r = await call("DELETE", `/api/proposals/${del.id}`, ver(del));
check("delete: a manager can't", r.status === 403);
as(SALES);
r = await call("DELETE", `/api/proposals/${del.id}`, {});
check("delete: a request without the version is refused", r.status === 422 && r.json.error.code === "version_required");
r = await call("DELETE", `/api/proposals/${del.id}`, { expected_version: del.version - 1 });
check("delete: a stale page can't delete", r.status === 409);
r = await call("DELETE", `/api/proposals/${del.id}`, ver(del));
check("delete: a draft is deleted", r.status === 200 && r.json.deleted === true, r.status);
check("delete: it is gone for the salesperson and the manager", (await call("GET", `/api/proposals/${del.id}`)).status === 404 && !(await call("GET", "/api/proposals")).json.proposals.some((x) => x.id === del.id));
as(MANAGER);
check("delete: ...and the manager no longer sees it", (await call("GET", `/api/proposals/${del.id}`)).status === 404 && !(await call("GET", "/api/proposals")).json.proposals.some((x) => x.id === del.id));
as(SALES);
r = await call("POST", "/api/proposals", { intake: delIntake });
check("delete: the same intake can be started again", r.status === 201 && r.json.existing === false && r.json.proposal.id !== del.id, `${r.status} ${r.json?.existing}`);
check("delete: a sent proposal can't be deleted", (await call("DELETE", `/api/proposals/${repeat.id}`, { expected_version: (await reload(repeat)).version })).status === 409);
let waiting = (await call("POST", "/api/proposals", { intake: intake({ company_name: `Delete waiting ${tag}` }) })).json.proposal;
waiting = (await call("POST", `/api/proposals/${waiting.id}/submit`, ver(waiting))).json.proposal;
check("delete: one waiting for the manager can't be deleted", (await call("DELETE", `/api/proposals/${waiting.id}`, ver(waiting))).status === 409);

// ---- a stale page can't skip the check by leaving the version out
let v = await approvedProposal("Versionless");
r = await call("POST", `/api/proposals/${v.id}/send`, {});
check("version: send without one is refused", r.status === 422 && r.json.error.code === "version_required");
r = await call("PATCH", `/api/proposals/${v.id}/sections/introduction`, { content: "A different introduction with plenty of words so that it would otherwise save fine." });
check("version: edit without one is refused, approval intact", r.status === 422 && (await reload(v)).status === "approved");
r = await call("POST", `/api/proposals/${v.id}/send`, { expected_version: v.version - 1 });
check("version: send from a stale page is refused", r.status === 409);

// ---- approve and request changes at the same moment: one wins
let race = (await call("POST", "/api/proposals", { intake: intake({ company_name: `Race ${tag}` }) })).json.proposal;
race = (await call("POST", `/api/proposals/${race.id}/submit`, ver(race))).json.proposal;
as(MANAGER);
const both = await Promise.all([
  call("POST", `/api/proposals/${race.id}/decision`, { decision: "approve", ...ver(race) }),
  call("POST", `/api/proposals/${race.id}/decision`, { decision: "request_changes", note: "No", ...ver(race) }),
]);
check("approval: simultaneous approve and request changes, exactly one wins", both.filter((x) => x.status === 200).length === 1 && both.filter((x) => x.status === 409).length === 1, both.map((x) => x.status).join("/"));
as(SALES);

// ---- an unsure send waits for a person, never resends by itself
let u = await approvedProposal("Unsure");
r = await call("POST", `/api/proposals/${u.id}/send`, { drill: "timeout", ...ver(u) });
u = await reload(u);
check("unsure: a timeout leaves it needing a check, not approved", u.status === "needs_checking", u.status);
r = await call("POST", `/api/proposals/${u.id}/send`, ver(u));
check("unsure: sending again is refused", r.status === 409 && r.json.error.code === "needs_checking");
r = await call("POST", `/api/proposals/${u.id}/resolve`, { outcome: "send_again", ...ver(u) });
check("unsure: a salesperson can't resolve it", r.status === 403);
as(MANAGER);
r = await call("POST", `/api/proposals/${u.id}/resolve`, { outcome: "send_again", ...ver(u) });
u = r.json.proposal;
check("unsure: manager can allow another send", r.status === 200 && u.status === "approved" && u.send_attempt === 1);
u = (await call("POST", `/api/proposals/${u.id}/send`, ver(u))).json.proposal;
check("unsure: ...which then delivers", ["sent", "exported"].includes(u.status));
let w = await approvedProposal("Arrived");
await call("POST", `/api/proposals/${w.id}/send`, { drill: "timeout", ...ver(w) });
w = await reload(w);
as(MANAGER);
r = await call("POST", `/api/proposals/${w.id}/resolve`, { outcome: "arrived", ...ver(w) });
check("unsure: manager can record that it arrived", r.status === 200 && ["sent", "exported"].includes(r.json.proposal.status) && r.json.proposal.delivery.confirmed_by === "Mary Manager");
as(SALES);

// ---- approved and sent versions are never overwritten
let h = await approvedProposal("History");
const approvedText = h.history?.at(-1)?.markdown ?? "";
r = await call("PATCH", `/api/proposals/${h.id}/sections/introduction`, { content: "This is a rewritten introduction that was added after the approval was already given to it.", ...ver(h) });
h = r.json.proposal;
check("history: the approved version survives a later edit", h.approval === null && h.history?.length === 1 && h.history[0].kind === "approved" && h.history[0].markdown === approvedText && !approvedText.includes("rewritten"));
h = (await call("POST", `/api/proposals/${h.id}/submit`, ver(h))).json.proposal;
as(MANAGER);
h = (await call("POST", `/api/proposals/${h.id}/decision`, { decision: "approve", ...ver(h) })).json.proposal;
as(SALES);
h = (await call("POST", `/api/proposals/${h.id}/send`, ver(h))).json.proposal;
check("history: each approval and the sent copy are all kept", h.history?.map((x) => x.kind).join() === "approved,approved,sent" && h.history[2].client_email === "amara.okafor@example.com");

// ---- a client link can be turned off
let z = await approvedProposal("Revoke");
z = (await call("POST", `/api/proposals/${z.id}/send`, ver(z))).json.proposal;
const link = `/p/${z.public_token}`;
const open_ = async () => { const keepC = cookie; cookie = ""; const s = [(await call("GET", link)).status, (await fetch(`${BASE}${link}/pdf`)).status]; cookie = keepC; return s.join("/"); };
check("revoke: the link works after sending", (await open_()) === "200/200");
r = await call("POST", `/api/proposals/${z.id}/revoke`, { reason: "Wrong client", ...ver(z) });
check("revoke: a salesperson can't", r.status === 403);
as(MANAGER);
r = await call("POST", `/api/proposals/${z.id}/revoke`, { reason: " ", ...ver(z) });
check("revoke: needs a reason", r.status === 422);
r = await call("POST", `/api/proposals/${z.id}/revoke`, { reason: "Wrong client", ...ver(z) });
check("revoke: the manager turns it off", r.status === 200 && r.json.proposal.revoked?.reason === "Wrong client" && r.json.proposal.status === z.status);
check("revoke: page and PDF are then not found", (await open_()) === "404/404");
r = await call("POST", `/api/proposals/${z.id}/revise`);
check("version 2: a manager can't start one", r.status === 403);
as(SALES);
const sentBefore = JSON.stringify((await call("GET", `/api/proposals/${z.id}`)).json.proposal);
const [v1, v2] = await Promise.all([call("POST", `/api/proposals/${z.id}/revise`), call("POST", `/api/proposals/${z.id}/revise`)]);
const next = v1.json.proposal;
check("version 2: an editable, unapproved copy with its own link", v1.status === 200 && next.status === "draft" && next.id !== z.id && next.approval === null && next.public_token !== z.public_token && next.revision_of === z.id && next.sections.length === 7, `HTTP ${v1.status}`);
check("version 2: a double click makes only one", v2.json.proposal?.id === next.id);
check("version 2: the sent one is unchanged", JSON.stringify((await call("GET", `/api/proposals/${z.id}`)).json.proposal) === sentBefore);
const early = await call("POST", `/api/proposals/${next.id}/revise`);
check("version 2: only a sent proposal can be revised", early.status === 409);
const made = (await call("POST", "/api/proposals", { intake: intake({ company_name: `Draft link ${tag}` }) })).json.proposal;
cookie = "";
check("revoke: draft and made-up links are not found", (await call("GET", `/p/${made.public_token}`)).status === 404 && (await call("GET", `/p/${"z".repeat(32)}`)).status === 404);
as(SALES);
r = await call("PATCH", `/api/proposals/${made.id}/terms`, { estimated_pricing: "-$1", ...ver(made) });
check("price: the refusal is said once", r.json.error.message === "That value can't be used." && !!r.json.error.fields.estimated_pricing);

// ---- fill from a call transcript
const call1 = "WEBVTT\n\n00:00:01.000 --> 00:00:04.000\n<v Sam>Thanks. So your company is Harbor Freight, right.\n\n00:00:05.000 --> 00:00:09.000\n<v Kemi>Yes. We agreed $7,000 fixed fee and 5 weeks.\n";
as(MANAGER);
check("transcript: a manager can't use it", (await call("POST", "/api/transcript", { text: call1 })).status === 403);
as(SALES);
r = await call("POST", "/api/transcript", { text: call1 });
const got = Object.fromEntries((r.json.suggestions ?? []).map((s) => [s.field, s]));
check("transcript: values come with their source line", r.status === 200 && got.company_name?.sources[0].n === 1 && got.estimated_pricing?.value === "$7,000 fixed fee" && got.estimated_pricing.needsConfirm && !got.client_email);
check("transcript: an empty file is refused", (await call("POST", "/api/transcript", { text: "  " })).status === 422);
const callIntake = intake({ company_name: `Harbor Freight ${tag}`, estimated_pricing: "$7,000 fixed fee" });
r = await call("POST", "/api/proposals", { intake: callIntake, transcript: { filled: ["estimated_pricing"] } });
check("transcript: it generates with the price from the notes, and the log says so", r.status === 201 && (await call("GET", `/api/proposals/${r.json.proposal.id}`)).json.events.some((e) => /Filled from call notes: estimated_pricing/.test(e.message)));

// ---- open questions from the AI are answered or dismissed with a reason
let oq = (await call("POST", "/api/proposals", { intake: intake({ company_name: `Asks ${tag}`, proposed_timeline: "" }) })).json.proposal;
const question = oq.open_questions[0];
{
  const before = oq.open_questions;
  let c = await call("POST", `/api/proposals/${oq.id}/questions`, { question, change: { field: "estimated_pricing", value: "$12,000 fixed fee" }, expected_version: oq.version });
  const q = c.json.proposal;
  check("questions: a new price given in answer is written into the proposal", c.status === 200 && q.intake.estimated_pricing === "$12,000 fixed fee" && q.sections.find((s) => s.key === "pricing").content.includes("$12,000") && q.question_answers[question].action === "resolved" && before.length === q.open_questions.length);
  oq = q;
  c = await call("POST", `/api/proposals/${oq.id}/questions`, { question, change: { field: "estimated_pricing", value: "12000" }, expected_version: oq.version });
  check("questions: a price with no currency is refused and nothing changes", c.status === 422);
}
r = await call("POST", `/api/proposals/${oq.id}/questions`, { question, action: "dismissed", reason: " ", ...ver(oq) });
check("questions: dismissing needs a reason", !!question && r.status === 422);
r = await call("POST", `/api/proposals/${oq.id}/questions`, { question, action: "dismissed", reason: "Client will confirm goals at kickoff", ...ver(oq) });
check("questions: the answer is kept with who and why", r.status === 200 && r.json.proposal.question_answers[question].by === "Sam Sales");
r = await call("POST", `/api/proposals/${oq.id}/questions`, { question: "Never asked?", action: "resolved", reason: "x y z", ...ver(r.json.proposal) });
check("questions: only real questions can be answered", r.status === 404);

// ---- a failed regeneration keeps the old text
let fr = (await call("POST", "/api/proposals", { intake: intake({ company_name: `Keeps ${tag}` }) })).json.proposal;
r = await call("POST", `/api/proposals/${fr.id}/sections/introduction`, { action: "regenerate", drill: "ai", ...ver(fr) });
const after = (await call("GET", `/api/proposals/${fr.id}`)).json.proposal;
check("failure: a failed regeneration keeps the old text and says so", r.status >= 500 && after.sections[0].content === fr.sections[0].content && /unchanged/.test(r.json.error.message), r.json.error.message);

// ---- behaviour that already worked, so it stays working
let kept1 = (await call("POST", "/api/proposals", { intake: intake({ company_name: `Regress ${tag}` }) })).json.proposal;
r = await call("PATCH", `/api/proposals/${kept1.id}/sections/introduction`, { content: "   ", ...ver(kept1) });
check("regression: an emptied section is refused", r.status === 422);
kept1 = (await call("POST", `/api/proposals/${kept1.id}/submit`, ver(kept1))).json.proposal;
r = await call("PATCH", `/api/proposals/${kept1.id}/sections/deliverables`, { content: "- A driver delivery form\n- A daily summary report for operations", ...ver(kept1) });
check("regression: editing while awaiting approval returns it to draft", r.json.proposal?.status === "draft");
const signedIn = cookie;
cookie = "";
check("regression: export needs a sign-in", (await call("GET", `/api/proposals/${kept1.id}/export?format=pdf`)).status === 401);
cookie = signedIn;

const failed = results.filter((x) => !x.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
server.kill();
process.exit(failed ? 1 : 0);

// End-to-end check of the seven brief scenarios against a running server.
// Usage: BASE_URL=http://localhost:3000 APP_PASSCODE=... APPROVER_CODE=... node scripts/e2e.mjs
// Server must run with FAILURE_DRILLS=on and RATE_LIMIT_SCALE=20. With AI_FAKE=1 no AI spend happens.
// Every case prints PASS/FAIL; failure cases print the run id that proves the failure was logged.

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const PASS = process.env.APP_PASSCODE ?? "";
const APPROVER = process.env.APPROVER_CODE ?? "";
const tag = `e2e-${Date.now()}`; // makes each test run's intake unique
let cookie = "";
const results = [];

async function call(method, path, body) {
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
check("unauthenticated API call is refused", (await call("GET", "/api/proposals")).status === 401 || !PASS);
if (PASS) {
  check("wrong passcode refused", (await call("POST", "/api/login", { passcode: "nope" })).status === 401);
  check("right passcode accepted", (await call("POST", "/api/login", { passcode: PASS })).status === 200);
}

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
r = await call("POST", "/api/proposals", { intake: intake({ company_name: `Greenleaf ${tag}`, client_email: "", estimated_pricing: "", proposed_timeline: "tbc", recommended_services: "" }) });
const gappy = r.json?.proposal;
const gapText = JSON.stringify(gappy?.sections ?? []);
check("2. missing optional facts: gaps are marked, not invented", r.status === 201 && gapText.includes("NEEDS INPUT: Estimated pricing") && gapText.includes("NEEDS INPUT: Proposed timeline") && !/\$0/.test(gapText));
r = await call("POST", `/api/proposals/${gappy.id}/submit`, ver(gappy));
check("2. a proposal with gaps can't be submitted for approval", r.status === 422 && /Resolve/.test(r.json.error.message));
r = await call("POST", "/api/proposals", { intake: intake({ company_name: `Bad ${tag}`, client_email: "not-an-email", date_of_call: "2026-13-45" }) });
check("2. bad email and impossible date rejected", r.status === 422 && r.json.error.fields.client_email && r.json.error.fields.date_of_call);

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
r = await call("PATCH", `/api/proposals/${p.id}/sections/introduction`, { content: "Edited", expected_version: p.version - 1 });
check("4. a stale edit is refused, nothing overwritten", r.status === 409);
r = await call("PATCH", `/api/proposals/${p.id}/sections/introduction`, { content: "Thank you for speaking with us. We understand the manual order entry problem well.", ...ver(p) });
p = r.json.proposal;
check("4. manual edit saved and previous version kept for undo", r.status === 200 && p.sections[0].edited_by_human && p.sections[0].previous_content);

// ---- 5. human approval
r = await call("POST", `/api/proposals/${p.id}/send`, ver(p));
check("5. sending a draft is refused", r.status === 403 && r.json.error.code === "not_approved");
const token = p.public_token;
check("5. client link is 404 before approval", (await call("GET", `/p/${token}`)).status === 404);
r = await call("POST", `/api/proposals/${p.id}/submit`, ver(p));
p = r.json.proposal;
check("5. submitted for approval", p.status === "pending_approval");
r = await call("POST", `/api/proposals/${p.id}/decision`, { decision: "approve", approver_name: "Mishael Edegwa", approver_code: APPROVER, ...ver(p) });
check("5. salesperson can't approve their own proposal", r.status === 403 && r.json.error.code === "self_approval", `run ${r.json?.error?.run_id}`);
r = await call("POST", `/api/proposals/${p.id}/decision`, { decision: "approve", approver_name: "Quadri", approver_code: "wrong", ...ver(p) });
check("5. wrong approver code refused", r.status === 403 && r.json.error.code === "bad_approver_code");
r = await call("POST", `/api/proposals/${p.id}/decision`, { decision: "approve", approver_name: "Quadri", approver_code: APPROVER, drill: "approval", ...ver(p) });
check("7. approval failure is surfaced with step and run id", r.status === 500 && r.json.error.step === "approval" && r.json.error.run_id, `run ${r.json?.error?.run_id}`);
p = (await call("GET", `/api/proposals/${p.id}`)).json.proposal;
r = await call("POST", `/api/proposals/${p.id}/decision`, { decision: "approve", approver_name: "Quadri", approver_code: APPROVER, note: "Looks good", ...ver(p) });
p = r.json.proposal;
check("5. second person approves", r.status === 200 && p.status === "approved" && p.approval.approved_by === "Quadri");
r = await call("PATCH", `/api/proposals/${p.id}/sections/deliverables`, { content: p.sections[3].content + "\n- A sneaky late addition", ...ver(p) });
p = r.json.proposal;
check("5. editing after approval cancels the approval", p.status === "draft" && p.approval === null);
r = await call("POST", `/api/proposals/${p.id}/send`, ver(p));
check("5. ...so it can't be sent", r.status === 403);
p = (await call("POST", `/api/proposals/${p.id}/submit`, ver(p))).json.proposal;
p = (await call("POST", `/api/proposals/${p.id}/decision`, { decision: "approve", approver_name: "Quadri", approver_code: APPROVER, ...ver(p) })).json.proposal;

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
const pub = await call("GET", `/p/${token}`);
check("6. client link shows the approved document", pub.status === 200 && pub.text.includes("Brightpath Logistics") && !pub.text.includes("DRAFT"));
const list = (await call("GET", "/api/proposals")).json.proposals;
check("6. proposal appears in the central log", list.some((x) => x.id === p.id && x.approval?.approved_by === "Quadri"));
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

const failed = results.filter((x) => !x.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);

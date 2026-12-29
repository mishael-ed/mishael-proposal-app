// Forced failures against an isolated copy of the app: local file storage, a stand-in AI service,
// throwaway accounts. Nothing here touches production. Run `npm run build` first.
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:http";

const PORT = 3470, BASE = `http://localhost:${PORT}`, AI_PORT = 3471, pw = "temp-pass-123";
const account = (email, name, role) => JSON.parse(execFileSync("node", ["scripts/make-user.mjs", email, name, role], { env: { ...process.env, PASSWORD: pw } }).toString().trim().split("\n").pop().replace(/,$/, ""));
const users = JSON.stringify([account("s@example.com", "Sam Sales", "salesperson"), account("m@example.com", "Mary Manager", "manager")]);

// A stand-in for the AI service that misbehaves on request.
let aiMode = "ok";
const good = JSON.stringify({
  introduction: "Thank you for speaking with us. We understand that orders are typed twice today and this slows your team down every evening.",
  project_scope: "We will build one intake workflow that reads emailed orders and flags unclear ones for a person to check.",
  recommended_approach: "1. Confirm the requirements with your team.\n2. Build the workflow.\n3. Test it together and hand over.",
  deliverables: "- An order intake workflow\n- A review queue\n- Staff training",
  open_questions: [], material_used: [],
});
const ai = createServer((req, res) => {
  req.resume();
  req.on("end", () => {
    const send = (status, body) => { res.writeHead(status, { "content-type": "application/json", "request-id": "req_stub" }); res.end(JSON.stringify(body)); };
    if (aiMode === "bad_key") return send(401, { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } });
    if (aiMode === "no_credit") return send(400, { type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API." } });
    if (aiMode === "server_error") return send(500, { type: "error", error: { type: "api_error", message: "stub outage" } });
    const [text, stop] = { ok: [good, "end_turn"], truncated: [good.slice(0, 120), "max_tokens"], refusal: ["", "refusal"], garbage: ["not json at all", "end_turn"] }[aiMode];
    send(200, { id: "msg_stub", type: "message", role: "assistant", model: "claude-sonnet-5-6", content: text ? [{ type: "text", text }] : [], stop_reason: stop, usage: { input_tokens: 10, output_tokens: 10 } });
  });
}).listen(AI_PORT);

const base = { ...process.env, APP_USERS: users, SESSION_SECRET: "failures", SUPABASE_URL: "", SUPABASE_SERVICE_ROLE_KEY: "", RESEND_API_KEY: "", EMAIL_REDIRECT_TO: "inbox@example.com", PUBLIC_BASE_URL: "https://proposals.example.test", AI_FAKE: "0", FAILURE_DRILLS: "off", RATE_LIMIT_SCALE: "20", ANTHROPIC_API_KEY: "stub-key", ANTHROPIC_BASE_URL: `http://localhost:${AI_PORT}` };
let server, jar = {}, cookie = "";
async function start(env) {
  server?.kill();
  await new Promise((r) => setTimeout(r, 800));
  server = spawn("node", ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { env: { ...base, ...env }, stdio: "ignore" });
  for (let i = 0; i < 60; i++) { try { await fetch(`${BASE}/login`); return; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  throw new Error("server did not start");
}
const call = async (method, path, body) => {
  const r = await fetch(BASE + path, { method, headers: { "Content-Type": "application/json", Cookie: cookie }, body: body && JSON.stringify(body), redirect: "manual" });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text, cookie: (r.headers.get("set-cookie") ?? "").split(";")[0] };
};
const login = async (who) => { cookie = ""; jar[who] = (await call("POST", "/api/login", { email: who, password: pw })).cookie; cookie = jar[who]; };
const as = (who) => (cookie = jar[who]);
const results = [];
const check = (name, ok, actual) => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${name}\n      ${actual}`); };
let n = 0;
const intake = () => ({ client_name: "Amara", client_email: "amara@example.com", company_name: `Failure ${Date.now()}-${++n}`, date_of_call: "2026-12-20", client_needs_summary: "Orders are typed twice.", project_scope: "One intake workflow.", goals_and_objectives: "Save time.", recommended_services: "Workflow; training.", proposed_timeline: "4 weeks", estimated_pricing: "$2,000 fixed fee" });
const said = (r) => `HTTP ${r.status}: ${r.json?.error?.message ?? r.text.slice(0, 160)}`;
const record = async (id) => (await call("GET", `/api/proposals/${id}`)).json.proposal;

try {
  // ---- AI failures
  await start({});
  await login("s@example.com");
  for (const [mode, code] of [["bad_key", "ai_auth"], ["server_error", "ai_error"], ["no_credit", "ai_credit"], ["truncated", "ai_truncated"], ["refusal", "ai_refused"], ["garbage", "ai_malformed"]]) {
    aiMode = mode;
    const r = await call("POST", "/api/proposals", { intake: intake() });
    const p = r.json?.error?.proposal_id ? await record(r.json.error.proposal_id) : null;
    check(`AI ${mode}: named error, record marked failed, nothing half-saved`, r.json?.error?.code === code && p?.status === "generation_failed" && p.sections.length === 0, `${r.json?.error?.code} / ${p?.status} / ${said(r)}`);
    if (mode === "bad_key") {
      aiMode = "ok";
      const again = await call("POST", `/api/proposals/${p.id}/generate`, { expected_version: p.version, confirm_repeat: true });
      check("AI: retry after the fault is fixed completes the same record", again.json?.proposal?.status === "draft" && again.json.proposal.id === p.id, `HTTP ${again.status}: ${again.json?.proposal?.status}`);
    }
  }

  // ---- email key rejected (the real email service, with a wrong key)
  aiMode = "ok";
  await start({ RESEND_API_KEY: "wrong-key-for-testing" });
  await login("s@example.com");
  let p = (await call("POST", "/api/proposals", { intake: intake() })).json.proposal;
  p = (await call("POST", `/api/proposals/${p.id}/submit`, { expected_version: p.version })).json.proposal;
  await login("m@example.com");
  p = (await call("POST", `/api/proposals/${p.id}/decision`, { decision: "approve", expected_version: p.version })).json.proposal;
  as("s@example.com");
  let r = await call("POST", `/api/proposals/${p.id}/send`, { expected_version: p.version, confirm_repeat: true });
  p = await record(p.id);
  check("bad email key: stays approved, nothing recorded as sent", r.json?.error?.code === "email_failed" && p.status === "approved" && !p.delivery, `${p.status} / ${said(r)}`);
  await start({});
  await login("s@example.com");
  p = await record(p.id);
  r = await call("POST", `/api/proposals/${p.id}/send`, { expected_version: p.version, confirm_repeat: true });
  check("bad email key: sending works once it is fixed", ["sent", "exported"].includes(r.json?.proposal?.status), `HTTP ${r.status}: ${r.json?.proposal?.status}`);

  // ---- database unavailable
  await start({ SUPABASE_URL: "https://no-such-project.invalid", SUPABASE_SERVICE_ROLE_KEY: "stub" });
  await login("s@example.com");
  check("database down: sign-in still works", !!cookie, cookie ? "signed in" : "refused");
  r = await call("GET", "/api/proposals");
  check("database down: the log says it can't be reached", r.status === 503 && r.json?.error?.code === "storage_failed", said(r));
  r = await call("POST", "/api/proposals", { intake: intake() });
  check("database down: nothing is generated or paid for", r.status === 503, said(r));
  cookie = "";
  r = await call("GET", `/p/${"a".repeat(32)}`);
  check("database down: the client page says try later, with no internals", /temporarily unavailable/.test(r.text) && !/no-such-project|ENOTFOUND/.test(r.text), `HTTP ${r.status}`);

  // ---- missing settings are named
  for (const name of ["SESSION_SECRET", "APP_USERS"]) {
    await start({ [name]: "" });
    r = await call("POST", "/api/login", { email: "s@example.com", password: pw });
    check(`missing ${name}: fails and names it`, r.status === 503 && r.text.includes(name), said(r));
  }
} finally {
  server?.kill();
  ai.close();
}
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);

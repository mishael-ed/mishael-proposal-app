# Mishael - Proposal App (Week 3)

A small web app that turns discovery-call notes into a client-ready proposal. Claude drafts it, a salesperson reviews and edits it, a manager approves it, and only then is it delivered to the client. Every proposal and every action is logged in one place.

## What it does

1. **Intake.** The salesperson fills in the intake fields (from `assets/intake-form-fields.md`) and can paste or upload supporting material (call notes, an old proposal).
2. **Generate.** Code checks the input first. Without company, salesperson, needs or scope, generation is refused, because the proposal would have to be invented. Other missing fields are allowed, but they appear as `[[NEEDS INPUT: …]]` markers, never guesses.
3. **Review.** Each section can be edited by hand, regenerated alone (with an optional instruction such as "shorter"), or undone. Figures in AI text that can't be found in the intake are flagged until someone confirms them.
4. **Approve.** "Submit for approval" is blocked while any gap, unchecked figure or missing client email remains. Managers see what's waiting at the top of their log, then approve or request changes. Approval is bound to a hash of the exact text, so any edit afterwards cancels it.
5. **Deliver.** The approved text is frozen into a final document at `/p/<token>` (with a PDF download) and emailed to the client, with the PDF attached, using the client email template, or prepared for manual sending if email isn't configured.
6. **Log.** The proposal log lists every proposal with status and approver. Each proposal has an activity log: every action is a run with a run id, its steps, and the step it failed at.

## Accounts and roles

| | Salesperson | Manager |
| --- | --- | --- |
| Sees | Their own proposals | Every proposal |
| Write, edit, regenerate, submit | Yes (their own) | No |
| Approve or request changes | No | Yes |
| Send an approved proposal | Yes (their own) | Yes |

Each person signs in with email and password. The API enforces the rules; the UI only hides buttons. The salesperson and approver names come from the signed-in account, so nobody can type someone else's name. Accounts are kept in `APP_USERS` with scrypt password hashes (`scripts/make-user.mjs`).

## Who does what: code vs AI

| Part | Done by | Why |
| --- | --- | --- |
| Input checks, gap detection, "is this ready?" | Code | Must be the same every time |
| Introduction, scope, approach, deliverables | Claude | Turning notes into prose is what the model is good at |
| Timeline and pricing | Code, copied verbatim from intake | AI never writes or changes a price or date |
| Header, next steps, client email | Code, from the templates | Fixed wording |
| Checking AI output | Code | Schema, empty or placeholder text, invented figures |

Claude never sees the client email, the call date, the salesperson or the price. It only gets what it needs to write.

## Model choice

`claude-sonnet-5-6` with `effort: medium` for full drafts and `effort: low` for single-section rewrites.

- **Not Opus 5.6:** it costs twice as much per token ($4/$20 vs $2/$10 per million tokens). Proposal prose from structured notes doesn't need Opus-level reasoning, and the personal key has a $75 cap for the whole programme.
- **Not Haiku 5.5:** it's much cheaper, but this text goes to paying clients. The quality risk wasn't worth saving cents per proposal. Haiku is the first thing to try if volume grows.
- Each Claude call is logged with its token counts and estimated cost (turn on "AI usage" in the activity log). A daily cap (`MAX_AI_CALLS_PER_DAY`) is counted in the database.
- Server-side refusal fallback (`fallbacks: "default"`) re-runs a declined request on Anthropic's recommended fallback model instead of failing.
- The same intake plus material is never generated twice. It opens the existing proposal (the fingerprint is unique in the database).

## Reliability

| Risk | What happens |
| --- | --- |
| Same input submitted twice, or two at once | Unique fingerprint: one proposal, the second request opens it |
| Two people edit or send at once | Every update is compare-and-set on `version`. The loser gets "this changed, reload" and nothing is overwritten |
| Email times out, then retried | Resend idempotency key derived from the approved content, so the client gets one email |
| Crash after the email was sent | Status stays `sending`. Retry reuses the same idempotency key, so no double send |
| Claude is down, slow, refuses, or returns bad output | 75s timeout, 1 retry, typed errors turned into plain messages, schema checked, run marked failed at step `ai`; the proposal can be retried from its saved intake |
| Activity log unavailable | The action is refused before anything happens: nothing unlogged reaches a client |
| Any failure | The run is marked failed with the step name. The proposal shows "Last failure" with run id; staff can open the technical details |

## Running locally

```bash
npm install
cp .env.example .env.local   # then fill in ANTHROPIC_API_KEY, APP_USERS, SESSION_SECRET
npm run dev                  # http://localhost:3000
```

Without Supabase settings, data goes to `.data/store.json` (development only; a deployment refuses to start without a database).

Credentials: `ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart`

## Tests

```bash
npm test                     # unit tests: intake rules, figure check, markdown escaping, sessions
npm run build
npm run test:e2e             # starts its own isolated server
```

The end-to-end suite runs the 7 brief scenarios plus role access, rerun and concurrency checks. It uses canned AI text, throwaway accounts and local storage, so it costs nothing and never touches the real database.

## Deploying (Vercel + Supabase)

1. Create a Supabase project. Run `supabase/schema.sql` in the SQL editor (it turns on row-level security with no policies, so the public key can access nothing).
2. `vercel` → set env vars: `ANTHROPIC_API_KEY`, `APP_USERS`, `SESSION_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, optionally `RESEND_API_KEY` and `PUBLIC_BASE_URL`. Set `FAILURE_DRILLS=on` only while recording the demo.
3. Open the URL in a private window on another device to check the shareable link.

No key ever reaches the browser: all Claude, Supabase and Resend calls are in server route handlers, and none of the variables use the `NEXT_PUBLIC_` prefix.

## Known limits

- The figure check proves only that a number in AI text appears somewhere in the intake. It can't tell whether a sentence uses a real number in the wrong way, or makes a claim with no number at all. The human review and approval exist for that.
- Supporting material is text only (paste, or `.txt`/`.md` files). PDFs and Word files aren't read.
- Accounts are set up by an admin in an environment variable: no self sign-up, password reset or change screen. A larger team would need a user table or an identity provider.
- The per-IP rate limit lives in memory, so on serverless it's per instance. The daily AI cap in the database is the real cost guard.
- Email: sent through Resend from `proposals@rationaledge.info`, a verified domain. In production the company verifies its own domain in Resend and sets `EMAIL_FROM` and its own `RESEND_API_KEY`. No code change is needed. Until then `EMAIL_REDIRECT_TO` sends every email to the builder's inbox, still addressed to the client by name, and the log records that the client was not emailed. A manager can change that address from the notice bar in the app. Remove the variable to go live.

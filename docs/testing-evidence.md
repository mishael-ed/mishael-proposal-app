# Testing evidence: Mishael - Proposal App

**Automated:** `scripts/e2e.mjs` runs the brief's scenarios against the production build. It passed 39/39 on three consecutive runs on 28 Dec 2026, in test mode (`AI_FAKE=1`, canned text, no AI spend), with failure drills on and local storage. Run ids below are from the third run. Re-run against the deployed app (Supabase) to get run ids that stay in the central log.

**Live with real Claude, Supabase and Resend (28 Dec 2026):** the rows marked *Manual* were run by script against the real services on a local server, and the AI output was read for quality. Real regeneration changed only Project Scope, and sending before approval returned 403. The proposal ids are in the central log. The "recording fails after send" drill is still to do.

| # | Scenario | How it was tested | Expected | Result | Evidence |
| --- | --- | --- | --- | --- | --- |
| 1 | Normal generation | e2e: complete intake | Structured draft, 7 sections, no gaps | Pass | Proposal `d9ff3f8f-dbd9-4396-a7d0-4a2484aefe1a` |
| 1 | Normal generation, real quality | *Manual:* "Complete intake" sample | Clear, specific, follows template, no invented figures | Pass | Proposal `0bfcc432-592b-4fb3-869a-ba6282ac4e6b`, `docs/sample-proposal.md`; no figures flagged; 4 open questions |
| 1b | Rerun the same input | e2e: same intake twice, then two at the same moment | One proposal; the second opens the first, no second AI call | Pass | `existing: true`, same id both times |
| 2 | Missing core facts | e2e: blank scope, "TBD" needs | Generation refused, fields named | Pass | HTTP 422 with `fields.project_scope`, `fields.client_needs_summary` |
| 2 | Missing optional facts | e2e: no price, timeline "tbc", no email | Gaps marked `[[NEEDS INPUT: …]]`; never $0; can't submit | Pass | Submit returned 422 "Resolve N issue(s)" |
| 2 | Missing info, real AI | *Manual:* "Missing information" sample | AI marks gaps and asks open questions instead of guessing | Pass | Proposal `4cfb9a2b-794c-4dff-a74c-567ee6b3c102`; gaps marked for goals, booking system, deliverables |
| 2 | Bad formats | e2e: invalid email, 2026-13-45 | Rejected with field messages | Pass | HTTP 422 |
| 3 | Supporting material | e2e: accepted and usage reported; 40,001 chars refused | Used and reported; oversized refused, not truncated | Pass | 422 on oversized |
| 3 | Material used relevantly, real AI | *Manual:* "With supporting material" sample | Mentions Shopify, the "no customer-facing bot" constraint and approval by head of support; "AI notes" lists what was used | Pass, one edit needed | Proposal `9a013ee4-bc5b-4268-862e-248e89f56f22`; used Shopify, GIG, no-bot and sign-off notes. It listed Ngozi's sign-off as a scope bullet, which a reviewer should move |
| 4 | Regenerate one section | e2e: regenerate Project Scope with "make it shorter" | Only that section changes | Pass | Changed: `project_scope` only |
| 4 | Guard rails | e2e: regenerate Pricing; edit with stale version | 422 (pricing is from intake); 409 (nothing overwritten) | Pass | |
| 5 | No send before approval | e2e: send a draft; open client link early | 403 `not_approved`; client link 404 | Pass | |
| 5 | Separation of duties | e2e: salesperson approves own; wrong code | 403 `self_approval`; 403 `bad_approver_code` | Pass | Run `8b131b01-7bde-4db0-8d6b-34e78d52e510` |
| 5 | Edit after approval | e2e: edit deliverables after approval | Approval withdrawn, back to draft, can't send | Pass | |
| 6 | Delivery + logging | e2e: send approved proposal | Final document published, email prepared or sent, record in log | Pass | Status `exported`, listed with approver |
| 6 | Double send | e2e: two sends at once, then a third | Delivered exactly once; third says "already delivered" | Pass | Statuses 200 / 409, then `already: true` |
| 6 | Real email | *Manual:* with `RESEND_API_KEY`, send to own address | Email arrives with working link | Pass (accepted by Resend) | Message id `01a2bcbd-d2bc-7079-b02d-7f91f0451ca1`; add inbox screenshot |
| 7 | AI failure | e2e: drill `ai` on generate, then retry | Marked failed at step `ai` with run id; retry works on same record | Pass | Run `9435714e-7524-4606-b330-ae367808087c` |
| 7 | Document failure | e2e: drill `document` on send | Clear error at step `document`, nothing sent, still approved | Pass | Run `a8592371-bdd8-4abd-b008-8b69e7ea1ff2` |
| 7 | Email failure | e2e: drill `email` on send | Clear error at step `email`, nothing sent, still approved | Pass | Run `fd758f68-5ab4-4fc6-aa08-12e6593e20aa` |
| 7 | Approval failure | e2e: drill `approval` | Error at step `approval` with run id | Pass | Run `f64059d4-ea14-483f-80c2-356990daf8d9` |
| 7 | Logging failure | e2e: drill `logging` on send | Refused before doing anything (fail closed) | Pass | Run `19c70759-a5e7-4cb7-b284-913d74102488` |
| 7 | Recorded after send fails | *Manual:* drill "Recording delivery fails" with email on | Message says the email WAS sent; Retry doesn't double-send | *To do* | |
| - | Access control | e2e: no cookie; wrong passcode | 401; 401 | Pass | |

Unit tests (`npm test`, 15 passing) cover intake rules, the invented-figure check, markdown escaping (no HTML injection), and session cookie signing.

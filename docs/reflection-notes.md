# Reflection notes (raw material: rewrite in your own words)

## What went wrong, and the root cause

1. **Two simultaneous sends could reopen a locked proposal.** The concurrency test found it. When a send lost the race, its error handler "released the lock" by setting the status back to `approved`, but the lock belonged to the *winning* send. A third request could then send again. Root cause: the cleanup checked the proposal's state ("is it sending?") rather than who took the lock. Fix: only the run that acquired the lock may release it (`lockedByUs`).
2. **The first concurrency test passed for the wrong reason.** The second send was blocked by my own rate limiter (HTTP 429), not by the version check. The test looked green while proving nothing. Fix: the test now fails if either response is 429, and the suite runs with a scaled rate limit. Lesson: check *why* a test passes, not just that it does.
3. **Local storage failed on OneDrive.** The project folder syncs with OneDrive, which briefly locks files, so the atomic file replace sometimes failed with `EPERM`. It surfaced correctly (run marked failed at step `lock` with the cause), but it was a real defect. Fix: retry the rename briefly on `EPERM`/`EBUSY`.
4. **A lost race stamped "Last failure" on a delivered proposal**, so the UI would have shown a scary error on a success. Fix: conflicts (409) are the caller's problem and don't mark the proposal.

5. **The database setup failed on first real use.** Supabase returned `42501 permission denied`: the schema turned on row-level security but never granted the server role access to the new tables, and this project didn't grant it automatically. All tests had used local file storage, so they couldn't catch it. Fix: explicit grants in `supabase/schema.sql`. Lesson: a passing test suite says nothing about the parts it swaps out.

## Trade-offs

- **Model:** Sonnet 5.6 over Opus 5.6 (half the price, and prose from structured notes doesn't need Opus) and over Haiku 5.5 (far cheaper, but client-facing quality risk). Medium effort for full drafts, low for one-section rewrites. Measured on 28 Dec: a full draft used 1,500 to 1,800 input and 1,200 to 2,100 output tokens ($0.015 to $0.024). One section rewrite cost $0.007.
- **AI writes less, on purpose:** pricing and timeline are copied from the intake, never written by Claude. This costs some polish (no AI-written "investment" paragraph) but removes the worst error: a wrong price in front of a client.
- **Claude sees less:** client email, call date, salesperson and price are never sent. That means less data shared, fewer tokens, and nothing for it to alter.
- **Refuse vs guess:** missing core facts (needs, scope) block generation entirely. Missing details produce marked gaps. The line is "would the AI have to invent the proposal?"
- **Fail closed on logging:** if the activity log can't be written, no action runs. That costs availability, but nothing unlogged reaches a client.
- **Shared approver code, not accounts:** quick to ship and enough to show a real gate, but the approver's identity is self-reported.

## Edge cases designed around

Empty input, wrong types, placeholder values ("TBD", "n/a"), invalid email, impossible dates (30 February), oversized notes (refused, not truncated), duplicate submits including simultaneous ones, stale edits from another tab, edits after approval, double sends, crashes after the email went out, AI refusals, truncation, schema failures, invented figures, and HTML injection in AI or user text.

## Questioning my own fixes

- **Is the figure check right?** It matches numbers, so "70% of staff" passes if "70%" appears anywhere in the intake, even in a different context. It also flags harmless numbers like "Phase 2 of 3". A passing check proves only that the numbers came from the input, not that the sentence is true. That's why approval exists, and it's stated as a limit.
- **Is the 3-minute "stuck" threshold right?** A send that crashed can be retried after 3 minutes. If a real send ever took longer (it shouldn't: 15s timeout, 2 tries), a retry could overlap it. The email idempotency key still prevents a duplicate email.
- **Duplicate detection is exact.** Changing one comma in the notes makes a "new" proposal and a new AI call. That's deliberate (no false merges), at the cost of occasional repeat spend.
- **The rate limit is per server instance** on serverless, so it's a speed bump, not a guarantee. The database-counted daily AI cap is the real guard.

## How the approach changed

Started from "Claude writes the proposal". Ended at "Claude writes four sections, code owns everything that could be wrong in a costly way". The approval moved from a status flag to a hash of the exact approved text, because a flag can't tell whether the text changed after approval.

## Next steps

Real user accounts with an approver role; PDF and Word upload for supporting material; a verified sending domain; an eval set of 20 past intakes to compare models and prompts on quality, not just cost.

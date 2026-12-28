# Proposal App

**Owner:** Mishael · **Last updated:** 28 December 2026
**Links:** App: https://mishael-proposal-app.vercel.app · Repo: https://github.com/mishael-ed/mishael-proposal-app · Demo video: *(add Loom URL)*

## Purpose and success criteria

**Who it's for:** the Koya Talent sales team, and the manager who signs off proposals.

**The problem:** after a discovery call, writing a proposal means pulling from notes, old proposals and templates by hand. It's slow, and quality depends on who writes it.

**What it does:** the salesperson enters the call details (and any notes). Claude drafts the proposal in the house template. The salesperson reviews and fixes it, a second person approves it, and only then does it go to the client. Every proposal is recorded in one log.

**What changes:** a first draft in about a minute instead of an hour or more. Every proposal follows the same structure. Nothing reaches a client without a second person's approval. Prices and timelines are always exactly what the salesperson entered.

**How success is measured:**

- Time from call to sent proposal
- Share of proposals approved on the first review
- Number of proposals sent with a wrong price or a missing detail (target: zero)
- AI cost per proposal, shown in each proposal's activity log

## How it works

1. **Intake:** the same fields as the existing proposal request form, plus optional pasted notes or text files.
2. **Draft:** the app checks the details first. If the basics are missing (company, needs, scope) it asks for them instead of guessing. Claude writes the introduction, scope, approach and deliverables. Timeline and pricing are copied word for word from the intake. Anything missing shows as a yellow **NEEDS INPUT** marker.
3. **Review:** edit any section, ask Claude to rewrite just one section ("make it shorter"), or undo. Numbers Claude wrote that aren't in your notes are flagged for you to check.
4. **Approve:** a second person approves with an approver code. You can't approve your own proposal. If anything changes after approval, it has to be approved again.
5. **Send:** the approved proposal becomes a web page the client can open and save as PDF. The client email (from the standard template) is sent, or prepared for you to send.
6. **Log:** the Proposal log shows every proposal, its status and its approver. Each proposal has a full activity history.

## How to use it

1. Open the app link and enter the team passcode.
2. Click **New proposal**, fill in the call details, paste any notes, then click **Generate draft proposal**.
3. Read every section. Fill in each yellow NEEDS INPUT marker with **Edit**. Use **Regenerate…** to have Claude rewrite one section. Confirm any flagged figures.
4. Check the client's name and email, then click **Submit for approval**. The button is only enabled when nothing is missing.
5. **Approver:** open the proposal, read it, enter your name and the approver code, then **Approve** or **Request changes** with a note.
6. Click **Send to client** (or **Finalise document & prepare email**, then send it from your mailbox).

## Appendix

**Assumptions:** the approver is a different person from the salesperson. Prices and timelines are decided by people, not the AI.

**Limitations:**

- The figure check only confirms that numbers come from your notes. It can't tell whether a sentence is true, which is why a person approves every proposal.
- The approver code is shared, so the approver's name is self-reported.
- Notes must be text (paste, or .txt/.md files). PDF and Word files aren't read.
- Email is in test setup: it only reaches the builder's own inbox. Before real use, the company verifies its own email domain and replaces the test sender and key (a settings change, no rebuild).

**Troubleshooting:**

- *"Generation failed"*: the proposal and your intake are saved. Click **Retry generation**. The red box says which step failed; "Show technical details" gives the run id.
- *"This proposal changed since you opened it"*: someone else edited it. Reload, and nothing is lost.
- *Can't submit*: the checklist on the right lists what's missing. Each item links to the section.
- *Email failed*: nothing was sent and the proposal is still approved. Try again, or check the activity log.

**Artefacts:** sample proposal (`docs/sample-proposal.md`), testing evidence (`docs/testing-evidence.md`), database schema (`supabase/schema.sql`).

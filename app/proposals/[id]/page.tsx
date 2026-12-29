"use client";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { ActivityLog } from "@/components/ActivityLog";
import { AddNotes, type Added } from "@/components/AddNotes";
import { AppShell } from "@/components/AppShell";
import { SectionCard } from "@/components/SectionCard";
import { History } from "@/components/History";
import { isStale } from "@/lib/limits";
import { Questions } from "@/components/Questions";
import { Button, Card, ErrorBox, Field, inputCls } from "@/components/ui";
import { DatePicker } from "@/components/DatePicker";
import { useUser } from "@/components/useUser";
import { api, fmtTime, STATUS_LABEL, type ApiError } from "@/lib/client";
import { renderClientEmail } from "@/lib/email-template";
import { suggestEmail } from "@/lib/email-hint";
import { blockingIssues, formatCallDate, proposalTitle } from "@/lib/sections";
import { DELETABLE, type Proposal, type ProposalEvent, type Role, type SectionKey } from "@/lib/types";

interface Loaded {
  proposal: Proposal;
  events: ProposalEvent[];
}
interface AppStatus {
  email: "email" | "export";
  email_redirect: string | null;
  public_url: string | null;
  failure_drills: boolean;
}

const DRILLS = [
  ["", "None"],
  ["ai", "AI call fails"],
  ["document", "Document creation fails"],
  ["email", "Email delivery fails"],
  ["timeout", "Email service gives no answer"],
  ["record", "Recording delivery fails (after email)"],
  ["approval", "Approval step fails"],
  ["logging", "Activity log unavailable"],
] as const;

export default function Page() {
  return (
    <Suspense>
      <ProposalPage />
    </Suspense>
  );
}

function ProposalPage() {
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  const user = useUser();
  const [data, setData] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<ApiError | null>(null);
  const [actionError, setActionError] = useState<{ title: string; error: ApiError } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [appStatus, setAppStatus] = useState<AppStatus | null>(null);
  const [drill, setDrill] = useState("");
  const [notice, setNotice] = useState<string | null>(search.get("existing") ? "This exact intake was already generated, so the existing draft was opened. No second AI call was made." : null);

  const load = useCallback(async () => {
    const r = await api<Loaded>(`/api/proposals/${id}`);
    if (r.ok) {
      setData(r.data);
      setLoadError(null);
    } else setLoadError(r.error);
  }, [id]);

  useEffect(() => {
    let alive = true;
    api<Loaded>(`/api/proposals/${id}`).then((r) => {
      if (!alive) return;
      if (r.ok) setData(r.data);
      else setLoadError(r.error);
    });
    api<AppStatus>("/api/status").then((r) => alive && r.ok && setAppStatus(r.data));
    return () => {
      alive = false;
    };
  }, [id]);

  // While something is running server-side, keep the page current.
  const status = data?.proposal.status;
  useEffect(() => {
    if (status !== "generating" && status !== "sending") return;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [status, load]);

  if (loadError)
    return (
      <AppShell>
        <ErrorBox error={loadError} title="Couldn't load this proposal" />
      </AppShell>
    );
  if (!data || !user)
    return (
      <AppShell>
        <p className="text-sm text-stone-500">Loading…</p>
      </AppShell>
    );

  const p = data.proposal;
  const locked = user.role !== "salesperson" || !["draft", "changes_requested", "pending_approval", "approved"].includes(p.status);
  const drillBody = drill ? { drill } : {};

  /** Runs one action. Always reloads so the activity log and last_error reflect what happened. */
  const act = async (key: string, title: string, url: string, method: string, body: Record<string, unknown> = {}, onData?: (data: Partial<Added>) => void) => {
    setBusy(key);
    setActionError(null);
    setNotice(null);
    const r = await api<{ proposal: Proposal; log_warning?: string | null; already?: boolean } & Partial<Added>>(url, {
      method,
      body: { expected_version: p.version, ...drillBody, ...body },
    });
    setBusy(null);
    // Nothing was sent. Ask, and only send if they say so.
    if (!r.ok && r.error.code === "sent_before") {
      if (window.confirm(r.error.message)) return act(key, title, url, method, { ...body, confirm_repeat: true }, onData);
      setNotice("Nothing was sent.");
      return false;
    }
    // Reloading with no session would go to the sign-in page and drop the typed text.
    if (r.ok || r.status !== 401) await load();
    if (!r.ok) {
      setActionError({ title, error: r.error });
      return false;
    }
    onData?.(r.data);
    if (r.data.log_warning) setNotice(`Done, but the activity log couldn't record it: ${r.data.log_warning}`);
    if (r.data.already) setNotice("This proposal was already delivered, so nothing was sent again.");
    return true;
  };

  const sectionUrl = (k: SectionKey) => `/api/proposals/${p.id}/sections/${k}`;
  const issues = p.sections.length ? blockingIssues(p) : [];

  return (
    <AppShell>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/" className="text-sm text-stone-500 hover:text-stone-900 hover:underline">
            ← All proposals
          </Link>
          <h1 className="text-2xl font-semibold tracking-tight">{proposalTitle(p.intake)}</h1>
          <p className="text-sm text-stone-500">
            For {p.intake.client_name ?? <em>client name missing</em>} · by {p.intake.salesperson_name} · call on{" "}
            {formatCallDate(p.intake.date_of_call) ?? <em>date missing</em>} · version {p.version}
          </p>
        </div>
        <span className={`rounded-md px-3 py-1 text-sm font-semibold ${STATUS_LABEL[p.status].tone}`} title={STATUS_LABEL[p.status].explain}>
          {STATUS_LABEL[p.status].label}
        </span>
      </div>

      {notice && <div className="anim-fade-up mb-4 rounded-md border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">{notice}</div>}
      {p.status === "changes_requested" && p.review_note && (
        <div className="mb-4 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-semibold">{user.role === "salesperson" ? "Your manager asked for changes" : "You asked for changes"}</p>
          <p className="mt-0.5 whitespace-pre-wrap">{p.review_note}</p>
          {user.role === "salesperson" && <p className="mt-1 text-xs">Edit or regenerate the sections below, then submit for approval again.</p>}
        </div>
      )}
      {actionError && (
        <div className="mb-4">
          <ErrorBox error={actionError.error} title={actionError.title} onDismiss={() => setActionError(null)} />
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[1fr_380px] xl:grid-rows-[auto_1fr] xl:items-start">
        <div className="order-2 space-y-4 xl:order-none xl:row-span-2">
          {p.status === "generating" && (
            <Card>
              <p className="flex items-center gap-2 text-sm">
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-stone-400 border-t-transparent" /> Claude is drafting this proposal…
              </p>
            </Card>
          )}
          {p.sections.length === 0 && p.status === "generation_failed" && (
            <Card>
              <p className="text-sm text-stone-600">No draft yet. Generation failed (see the right-hand panel). Your intake is saved, so retrying doesn&apos;t mean re-typing it.</p>
            </Card>
          )}
          {p.sections.map((s) => (
            <SectionCard
              key={s.key}
              section={s}
              locked={locked}
              busy={busy}
              fieldValue={s.key === "pricing" ? p.intake.estimated_pricing : s.key === "timeline" ? p.intake.proposed_timeline : null}
              onSaveField={(value) =>
                act(`save:${s.key}`, `Couldn't save ${s.title}`, `/api/proposals/${p.id}/terms`, "PATCH", { [s.key === "pricing" ? "estimated_pricing" : "proposed_timeline"]: value })
              }
              onSave={(content) => act(`save:${s.key}`, `Couldn't save ${s.title}`, sectionUrl(s.key), "PATCH", { content })}
              onRegenerate={(instruction) =>
                act(`regen:${s.key}`, `Couldn't regenerate ${s.title}`, sectionUrl(s.key), "POST", { action: "regenerate", instruction })
              }
              onAcknowledge={() => act(`ack:${s.key}`, "Couldn't record the check", sectionUrl(s.key), "POST", { action: "acknowledge" })}
            />
          ))}
        </div>

        <div className="order-1 space-y-4 xl:order-none">
          {p.last_error && !["sent", "exported"].includes(p.status) && (
            <ErrorBox
              title={`Last failure: ${p.last_error.action.replace(/_/g, " ")} (${fmtTime(p.last_error.at)})`}
              error={{ code: p.last_error.action, message: p.last_error.message, step: p.last_error.step, run_id: p.last_error.run_id }}
            />
          )}

          <NextStep p={p} role={user.role} issues={issues} busy={busy} act={act} appStatus={appStatus} />
          {["sent", "exported"].includes(p.status) && user.role === "salesperson" && <NewVersion id={p.id} />}
        </div>

        <aside className="order-3 space-y-4 xl:order-none">
          {["sent", "exported"].includes(p.status) && <ClientLink p={p} isManager={user.role === "manager"} busy={busy} act={act} />}
          {!locked && (
            <AddNotes
              key={p.id}
              current={p.supporting_material}
              busy={busy === "material"}
              disabled={!!busy}
              onAdd={async (text) => {
                let result: Added = { changed: [], filled: [], skipped: [] };
                const done = await act("material", "Couldn't update the proposal", `/api/proposals/${p.id}/material`, "POST", { text }, (data) => (result = { changed: data.changed ?? [], filled: data.filled ?? [], skipped: data.skipped ?? [] }));
                return done ? result : null;
              }}
            />
          )}
          <History versions={p.history ?? []} />
          {user.role === "salesperson" && DELETABLE.includes(p.status) && <DeleteDraft p={p} />}

          {(p.open_questions.length > 0 || p.material_notes.length > 0 || p.supporting_material) && (
            <Card title="AI notes">
              {p.open_questions.length > 0 && (
                <>
                  <p className="text-xs font-semibold text-stone-700">Questions to clarify with the client</p>
                  <Questions p={p} locked={locked} onAnswer={(question, action, reason) => act("question", "Couldn't record the answer", `/api/proposals/${p.id}/questions`, "POST", { question, action, reason })} />
                </>
              )}
              {p.supporting_material && (
                <>
                  <p className="text-xs font-semibold text-stone-700">How the supporting material was used</p>
                  {p.material_notes.length ? (
                    <ul className="mt-1 list-disc pl-4 text-sm">
                      {p.material_notes.map((q) => (
                        <li key={q}>{q}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-1 text-sm text-stone-500">The AI reported nothing relevant in it.</p>
                  )}
                </>
              )}
            </Card>
          )}

          {p.sections.length > 0 && (
            <Card title="Download">
              <div className="flex gap-2">
                <a className="rounded-md bg-stone-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-stone-700" href={`/api/proposals/${p.id}/export?format=pdf`}>
                  Download PDF
                </a>
                <a className="rounded-md border border-stone-300 px-3 py-1.5 text-sm hover:bg-stone-100" href={`/api/proposals/${p.id}/export?format=md`}>
                  Markdown
                </a>
              </div>
              {!p.final_document && <p className="mt-2 text-xs text-stone-500">Downloads are stamped DRAFT until the proposal is approved and finalised.</p>}
            </Card>
          )}

          {appStatus?.failure_drills && (
            <Card title="Failure drill (demo)">
              <select value={drill} onChange={(e) => setDrill(e.target.value)} className={inputCls}>
                {DRILLS.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-stone-500">Applies to your next action, to prove failures are caught and logged.</p>
            </Card>
          )}

          <ActivityLog events={data.events} />
        </aside>
      </div>
    </AppShell>
  );
}

type Act = (key: string, title: string, url: string, method: string, body?: Record<string, unknown>) => Promise<boolean>;

function NextStep({ p, role, issues, busy, act, appStatus }: { p: Proposal; role: Role; issues: ReturnType<typeof blockingIssues>; busy: string | null; act: Act; appStatus: AppStatus | null }) {
  const base = `/api/proposals/${p.id}`;

  if (role === "manager" && ["generating", "generation_failed", "draft", "changes_requested"].includes(p.status)) {
    return (
      <Card title="Waiting on the salesperson">
        <p className="text-sm text-stone-600">
          {p.status === "changes_requested" ? `You asked for changes: "${p.review_note}"` : "This proposal hasn't been submitted for your approval yet."}
        </p>
      </Card>
    );
  }
  if (role === "salesperson" && p.status === "pending_approval") {
    return (
      <Card title="Waiting for the manager">
        <p className="text-sm text-stone-600">Submitted for approval. You can send it once a manager approves it. Editing a section withdraws the submission.</p>
      </Card>
    );
  }

  if (p.status === "generation_failed" || p.status === "generating") {
    return (
      <Card title="Next step">
        <p className="mb-3 text-sm">{p.status === "generating" ? "If this takes more than a few minutes, the run probably crashed. You can retry." : "Generation failed. Retry when ready."}</p>
        <Button busy={busy === "retry"} onClick={() => act("retry", "Generation failed again", `${base}/generate`, "POST")}>
          Retry generation
        </Button>
      </Card>
    );
  }

  if (p.status === "draft" || p.status === "changes_requested") {
    return (
      <Card title="Next step: review, then submit for approval">
        <Recipient p={p} busy={busy} act={act} />
        {!p.intake.date_of_call && (
          <div className="mt-3">
            <p className="mb-1 text-xs font-semibold text-stone-700">Date of call</p>
            <DatePicker value="" onChange={(v) => v && act("date", "Couldn't save the date", `/api/proposals/${p.id}/terms`, "PATCH", { date_of_call: v })} />
          </div>
        )}
        <div className="mt-4">
          <p className="mb-1 text-xs font-semibold text-stone-700">Ready to submit?</p>
          {issues.length === 0 ? (
            <p className="text-sm text-emerald-700">✓ No gaps, unchecked figures or missing details.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {issues.map((i, n) => (
                <li key={n} className="flex gap-2 text-amber-900">
                  <span>•</span>
                  {i.section ? (
                    <a href={`#section-${i.section}`} className="underline decoration-amber-400">
                      {i.message}
                    </a>
                  ) : (
                    <span>{i.message}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
        <Button className="mt-4 w-full" disabled={issues.length > 0} busy={busy === "submit"} onClick={() => act("submit", "Couldn't submit for approval", `${base}/submit`, "POST")}>
          Submit for approval
        </Button>
      </Card>
    );
  }

  if (p.status === "pending_approval") return <ApproverPanel p={p} busy={busy} act={act} />;

  if (p.status === "needs_checking" || (p.status === "sending" && isStale(p.updated_at))) {
    return (
      <Card title="Did the client get it?">
        <p className="text-sm text-stone-700">
          The last send to <strong>{p.intake.client_email}</strong> didn&apos;t finish cleanly, so the email may or may not have gone. Nothing will be resent on its own.
        </p>
        {role === "manager" ? (
          <>
            <p className="mt-2 text-xs text-stone-500">Check the email service or ask the client, then choose.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button busy={busy === "arrived"} onClick={() => act("arrived", "Couldn't record that", `/api/proposals/${p.id}/resolve`, "POST", { outcome: "arrived" })}>
                It arrived
              </Button>
              <Button variant="secondary" busy={busy === "send_again"} onClick={() => act("send_again", "Couldn't allow another send", `/api/proposals/${p.id}/resolve`, "POST", { outcome: "send_again" })}>
                It didn&apos;t: allow sending again
              </Button>
            </div>
          </>
        ) : (
          <p className="mt-2 text-sm">Your manager needs to check this.</p>
        )}
      </Card>
    );
  }

  if (p.status === "approved" || p.status === "sending") {
    const url = appStatus?.public_url ? `${appStatus.public_url}/p/${p.public_token}` : "(public address not set)";
    const exportMode = appStatus?.email === "export";
    const email = renderClientEmail(p.intake, url, !exportMode);
    return (
      <Card title="Next step: deliver to client">
        <p className="mb-2 text-sm">
          Approved by <strong>{p.approval?.approved_by}</strong> on {p.approval && fmtTime(p.approval.approved_at)}.
          {p.approval?.note && <span className="block text-stone-600">Note: {p.approval.note}</span>}
        </p>
        <p className="text-xs text-stone-500">Any edit now cancels the approval and it must be approved again.</p>
        <div className="mt-3 rounded-md border border-stone-200 bg-stone-50 p-3 text-xs">
          <p>
            <strong>To:</strong> {p.intake.client_email}
            {!exportMode && appStatus?.email_redirect && <span className="text-amber-700"> (test setup: goes to {appStatus.email_redirect} instead)</span>}
          </p>
          <p>
            <strong>Subject:</strong> {email.subject}
          </p>
          <pre className="mt-2 font-sans whitespace-pre-wrap text-stone-700">{email.body}</pre>
          {!exportMode && <p className="mt-2 text-stone-500">Attached: the proposal as a PDF.</p>}
        </div>
        <Button className="mt-3 w-full" busy={busy === "send"} disabled={p.status === "sending"} onClick={() => act("send", "Delivery failed", `${base}/send`, "POST")}>
          {p.status === "sending" ? "Sending…" : exportMode ? "Finalise document & prepare email" : "Send to client"}
        </Button>
        {exportMode && <p className="mt-2 text-xs text-stone-500">Email sending is off on this server: you&apos;ll get the email to send from your own mailbox.</p>}
        {p.status === "approved" && (
          <details className="mt-3 text-xs">
            <summary className="cursor-pointer text-stone-600">Change the client name or email (needs approval again)</summary>
            <div className="mt-2">
              <Recipient p={p} busy={busy} act={act} />
            </div>
          </details>
        )}
      </Card>
    );
  }

  // sent / exported
  const d = p.delivery!;
  return (
    <Card title={p.status === "sent" ? "Delivered" : "Finalised: send the email"}>
      <p className="text-sm">
        {p.status === "sent" ? (
          <>
            {d.confirmed_by ? "Confirmed as received by" : "Accepted for delivery to"} <strong>{d.redirected_to ?? d.to}</strong> on {fmtTime(d.delivered_at)}.
            {!d.confirmed_by && <span className="block text-xs text-stone-500">The email service accepted it. Bounces aren&apos;t shown here.</span>}
            {d.redirected_to && <span className="block text-amber-700">Test setup: {d.to} was not emailed.</span>}
          </>
        ) : (
          <>The approved document is live. Send the email below to {d.to} from your mailbox.</>
        )}
      </p>
      <p className="mt-2 text-sm">
        Client link:{" "}
        <a className="break-all underline" href={d.public_url} target="_blank" rel="noreferrer">
          {d.public_url}
        </a>
      </p>
      {p.status === "exported" && (
        <div className="mt-3 flex flex-wrap gap-2">
          <a
            className="rounded-md bg-stone-900 px-3 py-1.5 text-sm font-medium text-white"
            href={`mailto:${d.to}?subject=${encodeURIComponent(d.subject)}&body=${encodeURIComponent(d.body)}`}
          >
            Open in email app
          </a>
          <Button variant="secondary" onClick={() => navigator.clipboard.writeText(d.body)}>
            Copy email text
          </Button>
        </div>
      )}
      {d.message_id && <p className="mt-2 font-mono text-xs text-stone-500">message id {d.message_id}</p>}
      <p className="mt-2 text-xs text-stone-500">Approved by {p.approval?.approved_by}. This proposal is now locked.</p>
    </Card>
  );
}

function Recipient({ p, busy, act }: { p: Proposal; busy: string | null; act: Act }) {
  const [name, setName] = useState(p.intake.client_name ?? "");
  const [email, setEmail] = useState(p.intake.client_email ?? "");
  const changed = name !== (p.intake.client_name ?? "") || email !== (p.intake.client_email ?? "");
  const hint = suggestEmail(email);
  const save = (extra: object = {}) => act("recipient", "Couldn't update the recipient", `/api/proposals/${p.id}/recipient`, "PATCH", { client_name: name, client_email: email, ...extra });
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-stone-700">Recipient</p>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Client name" className={inputCls} />
      <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="client@company.com" type="email" className={inputCls} />
      {hint && p.confirmed_email !== email && (
        <div className="mt-1 rounded-md bg-amber-50 p-2 text-xs text-amber-900">
          Did you mean <strong>{hint}</strong>?
          <div className="mt-1 flex gap-2">
            <button type="button" className="underline" onClick={() => setEmail(hint)}>
              Use it
            </button>
            <button type="button" className="underline" onClick={() => save({ confirm_email: true })}>
              No, what I typed is correct
            </button>
          </div>
        </div>
      )}
      {changed && (
        <Button variant="secondary" busy={busy === "recipient"} onClick={() => save()}>
          Save recipient
        </Button>
      )}
    </div>
  );
}

function NewVersion({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const start = async () => {
    setBusy(true);
    const r = await api<{ proposal: Proposal }>(`/api/proposals/${id}/revise`, { method: "POST" });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    router.push(`/proposals/${r.data.proposal.id}`);
  };
  return (
    <Card title="Client wants changes?">
      <p className="mb-2 text-xs text-stone-500">Makes a new draft from this one. It needs approval again. What the client already has stays as it is.</p>
      {error && <div className="mb-2"><ErrorBox error={error} title="Couldn't start a new version" /></div>}
      <Button variant="secondary" busy={busy} onClick={start}>
        Start a new version
      </Button>
    </Card>
  );
}

function ClientLink({ p, isManager, busy, act }: { p: Proposal; isManager: boolean; busy: string | null; act: Act }) {
  const [reason, setReason] = useState("");
  if (p.revoked) {
    return (
      <Card title="Client link is off">
        <p className="text-sm text-stone-600">
          Turned off by {p.revoked.by} on {fmtTime(p.revoked.at)}: {p.revoked.reason}
        </p>
      </Card>
    );
  }
  if (!isManager) return null;
  return (
    <Card title="Client link">
      <p className="mb-2 text-xs text-stone-500">Turning it off stops the online page and download. It can&apos;t recall the email or a PDF already saved, and it can&apos;t be turned back on.</p>
      <Field label="Reason" hint="Recorded in the activity log.">
        <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} className={inputCls} />
      </Field>
      <Button variant="secondary" className="mt-2" busy={busy === "revoke"} disabled={!reason.trim()} onClick={() => act("revoke", "Couldn't turn off the link", `/api/proposals/${p.id}/revoke`, "POST", { reason })}>
        Turn off client link
      </Button>
    </Card>
  );
}

function ApproverPanel({ p, busy, act }: { p: Proposal; busy: string | null; act: Act }) {
  const [note, setNote] = useState("");
  const base = `/api/proposals/${p.id}/decision`;
  return (
    <Card title="Your decision">
      <p className="mb-3 text-sm text-stone-600">
        Submitted by {p.submitted_by}. Review the full proposal on the left, then approve it or ask for changes. Nothing can reach the client until you approve it.
      </p>
      <Field label="Note" hint="Required when requesting changes.">
        <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} />
      </Field>
      <div className="mt-3 flex gap-2">
        <Button busy={busy === "approve"} onClick={() => act("approve", "Approval failed", base, "POST", { decision: "approve", note })}>
          Approve
        </Button>
        <Button variant="secondary" busy={busy === "changes"} onClick={() => act("changes", "Couldn't request changes", base, "POST", { decision: "request_changes", note })}>
          Request changes
        </Button>
      </div>
    </Card>
  );
}

/** Deleting is two steps in the page itself: ask, then confirm. */
function DeleteDraft({ p }: { p: Proposal }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const remove = async () => {
    setBusy(true);
    setError(null);
    const r = await api<{ deleted: boolean }>(`/api/proposals/${p.id}`, { method: "DELETE", body: { expected_version: p.version } });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    router.push("/");
  };
  return (
    <Card title="Delete this proposal">
      {!asking ? (
        <>
          <p className="mb-2 text-xs text-stone-500">Not needed any more? It is removed from the proposal log for everyone. It has not been sent to the client.</p>
          <Button variant="secondary" className="!border-red-300 !text-red-700 hover:!bg-red-50" onClick={() => setAsking(true)}>
            Delete this proposal
          </Button>
        </>
      ) : (
        <div className="anim-fade-up">
          <p className="mb-3 text-sm font-medium text-red-800">Delete &ldquo;{proposalTitle(p.intake)}&rdquo;? This can&apos;t be undone from the app.</p>
          {error && (
            <div className="mb-3">
              <ErrorBox error={error} title="Couldn't delete it" />
            </div>
          )}
          <div className="flex gap-2">
            <Button variant="danger" busy={busy} onClick={remove}>
              Yes, delete it
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => setAsking(false)}>
              Keep it
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}

"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type MouseEvent } from "react";
import { AppShell } from "@/components/AppShell";
import { FloatingProgress, Progress } from "@/components/Progress";
import { confirmDialog } from "@/components/confirm";
import { Card, ErrorBox, inputCls } from "@/components/ui";
import { useUser } from "@/components/useUser";
import { api, fmtTime, STATUS_LABEL, type ApiError } from "@/lib/client";
import { filterRows, statusCounts, waitingDays } from "@/lib/log";
import { DELETABLE, type Proposal, type ProposalStatus } from "@/lib/types";

/** The central log: every proposal, who owns it, where it is, and who approved it. */
export default function ProposalLog() {
  const [proposals, setProposals] = useState<Proposal[] | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const user = useUser();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<ProposalStatus | null>(null);
  // Read once, so rendering stays the same between updates.
  const [now] = useState(() => Date.now());
  const isManager = user?.role === "manager";
  const waiting = (proposals ?? []).filter((p) => p.status === "pending_approval");
  const sentBack = (proposals ?? []).filter((p) => p.status === "changes_requested");
  const shown = filterRows(proposals ?? [], status, query);

  // The whole row opens the proposal. The company name stays a real link for keyboard users.
  const openRow = (e: MouseEvent, id: string) => {
    if ((e.target as HTMLElement).closest("a") || window.getSelection()?.toString()) return;
    if (e.ctrlKey || e.metaKey) window.open(`/proposals/${id}`, "_blank");
    else router.push(`/proposals/${id}`);
  };

  const remove = async (p: Proposal) => {
    const yes = await confirmDialog({
      title: `Delete the draft for ${p.intake.company_name ?? "this client"}?`,
      message: "It is removed for everyone and can't be undone from the app. It has not been sent to the client.",
      confirmLabel: "Delete draft",
      cancelLabel: "Keep it",
      danger: true,
    });
    if (!yes) return;
    setDeleting(p.intake.company_name ?? "this client");
    const r = await api<{ deleted: boolean }>(`/api/proposals/${p.id}`, { method: "DELETE", body: { expected_version: p.version } });
    setDeleting(null);
    if (!r.ok) return setError(r.error);
    setError(null);
    setProposals((all) => (all ?? []).filter((x) => x.id !== p.id));
  };

  useEffect(() => {
    api<{ proposals: Proposal[] }>("/api/proposals").then((r) => (r.ok ? setProposals(r.data.proposals) : setError(r.error)));
  }, []);


  return (
    <AppShell>
      <div className="mb-5 flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Proposals</h1>
          <p className="text-sm text-stone-500">{isManager ? "The whole team's pipeline. Proposals waiting for your decision are at the top." : "Your proposals, their status, and who approved them."}</p>
        </div>
      </div>
      {isManager && proposals && (
        <Card className="mb-5" title={`Waiting for your approval (${waiting.length})`}>
          {waiting.length === 0 ? (
            <p className="text-sm text-stone-500">Nothing to review right now.</p>
          ) : (
            <ul className="divide-y divide-stone-100">
              {waiting.map((p, i) => (
                <li key={p.id} className="anim-fade-up" style={{ animationDelay: `${Math.min(i, 6) * 60}ms` }}>
                  <Link href={`/proposals/${p.id}`} className="-mx-2 flex flex-wrap items-center justify-between gap-2 rounded-md px-2 py-2 text-sm hover:bg-stone-50">
                    <span>
                      <span className="font-medium">{p.intake.company_name}</span>
                      <span className="text-stone-500">
                        {" "}
                        · from {p.submitted_by} · {p.intake.estimated_pricing}
                        {waitingDays(p, now) && <span className="font-medium text-amber-700"> · waiting {waitingDays(p, now)} day(s)</span>}
                      </span>
                    </span>
                    <span className="rounded-md bg-stone-900 px-3 py-1.5 font-medium text-white">Review</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
      {user?.role === "salesperson" && sentBack.length > 0 && (
        <Card className="mb-5 !border-amber-300 !bg-amber-50" title={`Changes requested by your manager (${sentBack.length})`}>
          <ul className="divide-y divide-amber-200">
            {sentBack.map((p) => (
              <li key={p.id}>
                <Link href={`/proposals/${p.id}`} className="-mx-2 flex flex-wrap items-center justify-between gap-2 rounded-md px-2 py-2 text-sm hover:bg-amber-100">
                  <span>
                    <span className="font-medium">{p.intake.company_name}</span>
                    <span className="block text-amber-900">“{p.review_note}”</span>
                  </span>
                  <span className="rounded-md bg-stone-900 px-3 py-1.5 font-medium text-white">Open and fix</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {error && <ErrorBox error={error} title="Couldn't load the proposal log" />}
      {!proposals && !error && <Progress className="mx-auto max-w-md" label="Loading your proposals…" usual={2} />}
      {deleting && <FloatingProgress label={`Deleting the draft for ${deleting}…`} usual={2} />}
      {proposals && proposals.length === 0 && (
        <Card>
          <p className="text-sm text-stone-600">
            No proposals yet.{" "}
            {user?.role === "salesperson" && (
              <Link className="underline" href="/new">
                Create the first one
              </Link>
            )}
          </p>
        </Card>
      )}
      {proposals && proposals.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-2 text-xs">
            <FilterButton label="All" count={proposals.length} tone="bg-stone-900 text-white" on={!status} onClick={() => setStatus(null)} />
            {statusCounts(proposals).map(([s, n]) => (
              <FilterButton key={s} label={STATUS_LABEL[s].label} count={n} tone={STATUS_LABEL[s].tone} on={status === s} onClick={() => setStatus(status === s ? null : s)} />
            ))}
          </div>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by company, client, salesperson or status"
          aria-label="Search proposals"
          className={`${inputCls} w-full sm:ml-auto sm:max-w-md`}
        />
        </div>
      )}
      {proposals && proposals.length > 0 && shown.length === 0 && <p className="text-sm text-stone-500">{query ? `Nothing matches “${query}”${status ? ` under ${STATUS_LABEL[status].label}` : ""}.` : "No proposals with that status."}</p>}
      {shown.length > 0 && (
        <ul className="space-y-2 sm:hidden">
          {shown.map((p, i) => (
            <li key={p.id} className="anim-fade-up" style={{ animationDelay: `${Math.min(i, 8) * 45}ms` }}>
              <Link href={`/proposals/${p.id}`} className="block rounded-lg border border-stone-200 bg-white p-3 shadow-sm active:bg-stone-50">
                <span className="flex items-start justify-between gap-2">
                  <span className="font-medium">{p.intake.company_name}</span>
                  <span className={`shrink-0 rounded px-2 py-0.5 text-xs font-medium ${STATUS_LABEL[p.status].tone}`}>{STATUS_LABEL[p.status].label}</span>
                </span>
                <span className="mt-1 block text-sm text-stone-600">
                  {p.intake.client_name ?? "Client name missing"} · {p.intake.salesperson_name}
                </span>
                <span className="mt-1 block text-xs text-stone-500">
                  Updated {fmtTime(p.updated_at)}
                  {p.approval?.approved_by ? ` · approved by ${p.approval.approved_by}` : ""}
                  {waitingDays(p, now) ? ` · waiting ${waitingDays(p, now)} day(s)` : ""}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {shown.length > 0 && (
        <div className="hidden overflow-x-auto rounded-lg border border-stone-200 bg-white shadow-sm sm:block">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-stone-200 bg-stone-50 text-xs uppercase tracking-wide text-stone-500">
              <tr>
                <th className="px-4 py-2">Company</th>
                <th className="px-4 py-2">Client</th>
                <th className="px-4 py-2">Salesperson</th>
                <th className="px-4 py-2">Status</th>
                <th className="px-4 py-2">Approved by</th>
                <th className="px-4 py-2">Updated</th>
                <th className="px-4 py-2"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p, i) => (
                <tr key={p.id} style={{ animationDelay: `${Math.min(i, 10) * 35}ms` }} onClick={(e) => openRow(e, p.id)} className="anim-fade-in cursor-pointer border-b border-stone-100 last:border-0 hover:bg-stone-50">
                  <td className="px-4 py-2 font-medium">
                    <Link href={`/proposals/${p.id}`} className="hover:underline">
                      {p.intake.company_name}
                    </Link>
                    {p.last_error && p.status !== "sent" && p.status !== "exported" && (
                      <span className="ml-2 rounded bg-red-100 px-1.5 text-xs text-red-800" title={p.last_error.message}>
                        error at {p.last_error.step}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2">
                    {p.intake.client_name ?? <span className="text-stone-400">missing</span>}
                    <div className="text-xs text-stone-500">{p.intake.client_email ?? "no email"}</div>
                  </td>
                  <td className="px-4 py-2">{p.intake.salesperson_name}</td>
                  <td className="px-4 py-2">
                    <span className={`rounded px-2 py-0.5 text-xs font-medium ${STATUS_LABEL[p.status].tone}`}>{STATUS_LABEL[p.status].label}</span>
                    {waitingDays(p, now) && <span className="ml-1 text-xs font-medium text-amber-700">{waitingDays(p, now)} day(s)</span>}
                  </td>
                  <td className="px-4 py-2">{p.approval?.approved_by ?? <span className="text-stone-400">-</span>}</td>
                  <td className="px-4 py-2 text-stone-500">{fmtTime(p.updated_at)}</td>
                  <td className="px-2 py-2 text-right">
                    {user?.role === "salesperson" && DELETABLE.includes(p.status) && (
                      <button type="button" onClick={(e) => {
                          e.stopPropagation();
                          void remove(p);
                        }} aria-label={`Delete the draft for ${p.intake.company_name}`} title="Delete this draft" className="rounded-md p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-700">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M9 7V4h6v3" />
                        </svg>
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AppShell>
  );
}

function FilterButton({ label, count, tone, on, onClick }: { label: string; count: number; tone: string; on: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={`rounded-md px-2.5 py-1 font-medium ${on ? `${tone} ring-2 ring-stone-900 ring-offset-1` : "border border-stone-300 bg-white text-stone-700 hover:bg-stone-100"}`}>
      {label} <span className="opacity-70">{count}</span>
    </button>
  );
}

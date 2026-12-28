"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type MouseEvent } from "react";
import { AppShell } from "@/components/AppShell";
import { Card, ErrorBox, inputCls } from "@/components/ui";
import { useUser } from "@/components/useUser";
import { api, fmtTime, STATUS_LABEL, type ApiError } from "@/lib/client";
import { matchesSearch, waitingDays } from "@/lib/log";
import type { Proposal } from "@/lib/types";

/** The central log: every proposal, who owns it, where it is, and who approved it. */
export default function ProposalLog() {
  const [proposals, setProposals] = useState<Proposal[] | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const user = useUser();
  const router = useRouter();
  const [query, setQuery] = useState("");
  // Read once, so rendering stays the same between updates.
  const [now] = useState(() => Date.now());
  const isManager = user?.role === "manager";
  const waiting = (proposals ?? []).filter((p) => p.status === "pending_approval");
  const sentBack = (proposals ?? []).filter((p) => p.status === "changes_requested");
  const shown = (proposals ?? []).filter((p) => matchesSearch(p, query));

  // The whole row opens the proposal. The company name stays a real link for keyboard users.
  const openRow = (e: MouseEvent, id: string) => {
    if ((e.target as HTMLElement).closest("a") || window.getSelection()?.toString()) return;
    if (e.ctrlKey || e.metaKey) window.open(`/proposals/${id}`, "_blank");
    else router.push(`/proposals/${id}`);
  };

  useEffect(() => {
    api<{ proposals: Proposal[] }>("/api/proposals").then((r) => (r.ok ? setProposals(r.data.proposals) : setError(r.error)));
  }, []);

  const counts = (proposals ?? []).reduce<Record<string, number>>((acc, p) => ((acc[p.status] = (acc[p.status] ?? 0) + 1), acc), {});

  return (
    <AppShell>
      <div className="mb-5 flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Proposal log</h1>
          <p className="text-sm text-stone-500">{isManager ? "The whole team's pipeline. Proposals waiting for your decision are at the top." : "Your proposals, their status, and who approved them."}</p>
        </div>
        {proposals && (
          <div className="flex gap-2 text-xs">
            {Object.entries(counts).map(([s, n]) => (
              <span key={s} className={`rounded px-2 py-1 ${STATUS_LABEL[s as Proposal["status"]].tone}`}>
                {STATUS_LABEL[s as Proposal["status"]].label}: {n}
              </span>
            ))}
          </div>
        )}
      </div>
      {isManager && proposals && (
        <Card className="mb-5" title={`Waiting for your approval (${waiting.length})`}>
          {waiting.length === 0 ? (
            <p className="text-sm text-stone-500">Nothing to review right now.</p>
          ) : (
            <ul className="divide-y divide-stone-100">
              {waiting.map((p) => (
                <li key={p.id}>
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
      {!proposals && !error && <p className="text-sm text-stone-500">Loading…</p>}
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
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by company, client, salesperson or status"
          aria-label="Search proposals"
          className={`${inputCls} mb-3 max-w-md`}
        />
      )}
      {proposals && proposals.length > 0 && shown.length === 0 && <p className="text-sm text-stone-500">Nothing matches “{query}”.</p>}
      {shown.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-stone-200 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-stone-200 bg-stone-50 text-xs uppercase tracking-wide text-stone-500">
              <tr>
                <th className="px-4 py-2">Company</th>
                <th className="px-4 py-2">Client</th>
                <th className="px-4 py-2">Salesperson</th>
                <th className="px-4 py-2">Status</th>
                <th className="px-4 py-2">Approved by</th>
                <th className="px-4 py-2">Updated</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.id} onClick={(e) => openRow(e, p.id)} className="cursor-pointer border-b border-stone-100 last:border-0 hover:bg-stone-50">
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
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AppShell>
  );
}

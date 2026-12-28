"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Card, ErrorBox } from "@/components/ui";
import { api, fmtTime, STATUS_LABEL, type ApiError } from "@/lib/client";
import type { Proposal } from "@/lib/types";

/** The central log: every proposal, who owns it, where it is, and who approved it. */
export default function ProposalLog() {
  const [proposals, setProposals] = useState<Proposal[] | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  useEffect(() => {
    api<{ proposals: Proposal[] }>("/api/proposals").then((r) => (r.ok ? setProposals(r.data.proposals) : setError(r.error)));
  }, []);

  const counts = (proposals ?? []).reduce<Record<string, number>>((acc, p) => ((acc[p.status] = (acc[p.status] ?? 0) + 1), acc), {});

  return (
    <AppShell>
      <div className="mb-5 flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Proposal log</h1>
          <p className="text-sm text-stone-500">Every proposal, its status, and who approved it. Open one to review, approve or send.</p>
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
      {error && <ErrorBox error={error} title="Couldn't load the proposal log" />}
      {!proposals && !error && <p className="text-sm text-stone-500">Loading…</p>}
      {proposals && proposals.length === 0 && (
        <Card>
          <p className="text-sm text-stone-600">
            No proposals yet. <Link className="underline" href="/new">Create the first one</Link>.
          </p>
        </Card>
      )}
      {proposals && proposals.length > 0 && (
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
              {proposals.map((p) => (
                <tr key={p.id} className="border-b border-stone-100 last:border-0 hover:bg-stone-50">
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

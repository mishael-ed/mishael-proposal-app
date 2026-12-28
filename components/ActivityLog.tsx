"use client";
import { useState } from "react";
import { fmtTime } from "@/lib/client";
import type { ProposalEvent } from "@/lib/types";
import { Card } from "./ui";

const DOT: Record<ProposalEvent["status"], string> = {
  started: "bg-sky-400",
  succeeded: "bg-emerald-500",
  failed: "bg-red-600",
  info: "bg-stone-400",
};

/** The audit trail: every action as a run, each with its steps. Failed runs show the failing step. */
export function ActivityLog({ events }: { events: ProposalEvent[] }) {
  const [showAi, setShowAi] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const shown = events.filter((e) => showAi || e.action !== "ai_call");
  return (
    <Card
      title="Activity log"
      actions={
        <label className="flex items-center gap-1 text-xs text-stone-500">
          <input type="checkbox" checked={showAi} onChange={(e) => setShowAi(e.target.checked)} /> AI usage
        </label>
      }
    >
      {shown.length === 0 && <p className="text-xs text-stone-500">No activity yet.</p>}
      <ol className="max-h-[28rem] space-y-1.5 overflow-y-auto text-xs">
        {shown.map((e) => (
          <li key={e.id}>
            <button onClick={() => setOpenId(openId === e.id ? null : e.id)} className="flex w-full items-start gap-2 text-left">
              <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${DOT[e.status]}`} />
              <span className="flex-1">
                <span className={e.status === "failed" ? "font-semibold text-red-800" : "text-stone-800"}>{e.message}</span>
                <span className="block text-stone-400">
                  {fmtTime(e.created_at)} · {e.action}
                  {e.step && e.status === "failed" ? ` · failed at ${e.step}` : ""}
                </span>
              </span>
            </button>
            {openId === e.id && (
              <pre className="mt-1 ml-4 overflow-x-auto rounded bg-stone-100 p-2 text-[11px] whitespace-pre-wrap">
                {JSON.stringify({ run_id: e.run_id, step: e.step, status: e.status, detail: e.detail }, null, 2)}
              </pre>
            )}
          </li>
        ))}
      </ol>
    </Card>
  );
}

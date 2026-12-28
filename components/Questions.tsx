"use client";
import { useState } from "react";
import type { Proposal } from "@/lib/types";
import { inputCls } from "./ui";

/** Questions the AI raised. Each is resolved or dismissed, with a reason, before approval. */
export function Questions({ p, locked, onAnswer }: { p: Proposal; locked: boolean; onAnswer: (question: string, action: "resolved" | "dismissed", reason: string) => Promise<boolean> }) {
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const button = "rounded border border-stone-300 bg-white px-2 py-0.5 text-xs font-medium hover:bg-stone-50 disabled:opacity-50";
  return (
    <ul className="mt-1 mb-3 space-y-3 text-sm">
      {p.open_questions.map((q) => {
        const a = p.question_answers?.[q];
        const reason = reasons[q] ?? "";
        return (
          <li key={q}>
            <p>{q}</p>
            {a ? (
              <p className="mt-0.5 text-xs text-emerald-700">
                {a.action === "resolved" ? "Resolved" : "Dismissed"} by {a.by}: {a.reason}
              </p>
            ) : (
              !locked && (
                <div className="mt-1">
                  <input
                    aria-label={`Answer: ${q}`}
                    value={reason}
                    maxLength={500}
                    onChange={(e) => setReasons({ ...reasons, [q]: e.target.value })}
                    placeholder="What was decided, or why it doesn't matter"
                    className={`${inputCls} py-1 text-xs`}
                  />
                  <div className="mt-1 flex gap-2">
                    {(["resolved", "dismissed"] as const).map((action) => (
                      <button key={action} type="button" className={button} disabled={reason.trim().length < 3} onClick={() => onAnswer(q, action, reason)}>
                        {action === "resolved" ? "Resolved" : "Dismiss"}
                      </button>
                    ))}
                  </div>
                </div>
              )
            )}
          </li>
        );
      })}
    </ul>
  );
}

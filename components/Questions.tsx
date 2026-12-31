"use client";
import { useState } from "react";
import { questionField, type TermsField } from "@/lib/question-field";
import type { Proposal } from "@/lib/types";
import { inputCls } from "./ui";

/**
 * Questions the AI raised. Each is resolved or dismissed, with a reason, before approval. A price or
 * timeline question also offers to change that value in the proposal.
 */
export function Questions({ p, locked, onAnswer, onChange }: { p: Proposal; locked: boolean; onAnswer: (question: string, action: "resolved" | "dismissed", reason: string) => Promise<boolean>; onChange: (question: string, field: TermsField, value: string) => Promise<boolean> }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const button = "rounded border border-stone-300 bg-white px-2 py-0.5 text-xs font-medium hover:bg-stone-50 disabled:opacity-50";
  return (
    <ul className="mt-1 mb-3 space-y-3 text-sm">
      {p.open_questions.map((q) => {
        const a = p.question_answers?.[q];
        const reason = reasons[q] ?? "";
        const field = questionField(q);
        const word = field === "estimated_pricing" ? "price" : "timeline";
        const value = field ? (values[q] ?? p.intake[field] ?? "") : "";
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
                  {field && (
                    <div className="mb-2 rounded-md border border-violet-200 bg-violet-50 p-2">
                      <label className="block text-xs font-semibold text-stone-800">
                        The {word} the proposal should show
                        <input value={value} onChange={(e) => setValues({ ...values, [q]: e.target.value })} className={`${inputCls} mt-1 py-1 text-xs font-normal`} />
                      </label>
                      <button type="button" className={`${button} mt-1`} disabled={!value.trim()} onClick={() => onChange(q, field, value)}>
                        {value.trim() === (p.intake[field] ?? "") ? `Keep this ${word}` : `Change the ${word} in the proposal`}
                      </button>
                    </div>
                  )}
                  <p className="mb-1 text-xs text-stone-500">{field ? "Or leave a note. A note doesn't change the proposal." : "This note doesn't change the proposal."}</p>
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

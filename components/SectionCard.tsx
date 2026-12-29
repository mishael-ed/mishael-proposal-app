"use client";
import { useState } from "react";
import { markdownToHtml } from "@/lib/markdown";
import { findGaps } from "@/lib/sections";
import type { Section } from "@/lib/types";
import { confirmDialog } from "./confirm";
import { Button, inputCls } from "./ui";

const SOURCE_BADGE: Record<Section["source"], { label: string; cls: string; tip: string }> = {
  ai: { label: "AI draft", cls: "bg-violet-100 text-violet-800", tip: "Written by Claude from the intake. Check it." },
  intake: { label: "From intake", cls: "bg-sky-100 text-sky-800", tip: "Copied word for word from the intake. The AI doesn't touch it." },
  fixed: { label: "Template", cls: "bg-stone-200 text-stone-700", tip: "Standard template text." },
};

export function SectionCard({
  section,
  locked,
  busy,
  onSave,
  onRegenerate,
  onAcknowledge,
  fieldValue,
  onSaveField,
}: {
  section: Section;
  locked: boolean;
  busy: string | null;
  onSave: (content: string) => Promise<boolean>;
  onRegenerate: (instruction: string) => Promise<boolean>;
  onAcknowledge: () => Promise<boolean>;
  /** For price and timeline: the value behind the section. Editing changes this, not the text. */
  fieldValue?: string | null;
  onSaveField?: (value: string) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(section.content);
  // The version the typing started from, to notice if someone else saved meanwhile.
  const [startedAt, setStartedAt] = useState(section.updated_at);
  const changedUnderneath = editing && section.updated_at !== startedAt;
  const [regenOpen, setRegenOpen] = useState(false);
  const [instruction, setInstruction] = useState("");
  const gaps = findGaps(section.content);
  const badge = SOURCE_BADGE[section.source];
  const isBusy = busy?.endsWith(`:${section.key}`) ?? false;

  return (
    <article id={`section-${section.key}`} className="rounded-lg border border-stone-200 bg-white shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-stone-100 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-semibold">{section.title}</h3>
          <span title={badge.tip} className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${badge.cls}`}>
            {badge.label}
          </span>
          {section.edited_by_human && <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-medium text-emerald-800">Edited</span>}
          {gaps.length > 0 && <span className="rounded bg-amber-200 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900">{gaps.length} gap(s)</span>}
        </div>
        {!locked && !editing && (
          <div className="ml-auto flex gap-1">
            {section.previous_content && section.source !== "intake" && (
              <Button variant="ghost" busy={busy === `undo:${section.key}`} disabled={!!busy} onClick={() => onSave(section.previous_content!)} title="Restore the previous version of this section">
                Undo
              </Button>
            )}
            <Button variant="ghost" disabled={!!busy} onClick={() => (setDraft(section.source === "intake" ? (fieldValue ?? "") : section.content), setStartedAt(section.updated_at), setEditing(true))}>
              Edit
            </Button>
            {section.source === "ai" && (
              <Button variant="secondary" disabled={!!busy} onClick={() => setRegenOpen(!regenOpen)}>
                Regenerate…
              </Button>
            )}
          </div>
        )}
      </header>

      {regenOpen && !editing && !locked && (
        <div className="anim-fade-up flex flex-wrap items-center gap-2 border-b border-stone-100 bg-violet-50/50 px-4 py-2">
          <input
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            maxLength={500}
            placeholder='Optional instruction, e.g. "shorter" or "mention their Shopify setup"'
            className={`${inputCls} flex-1 py-1.5`}
          />
          <Button
            busy={busy === `regen:${section.key}`}
            disabled={!!busy}
            onClick={async () => {
              if (
                section.edited_by_human &&
                !(await confirmDialog({
                  title: "Replace your wording?",
                  message: "This section was edited by hand. Regenerating replaces your wording. Undo brings it back.",
                  confirmLabel: "Regenerate",
                  cancelLabel: "Keep my wording",
                }))
              )
                return;
              if (await onRegenerate(instruction)) {
                setRegenOpen(false);
                setInstruction("");
              }
            }}
          >
            Regenerate this section only
          </Button>
        </div>
      )}

      <div className="px-4 py-3">
        {editing ? (
          <div className="space-y-2">
            {changedUnderneath && (
              <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                <p className="font-semibold">This section was changed elsewhere while you were typing. Your text is still in the box.</p>
                <p className="mt-1">The saved version now reads:</p>
                <div className="mt-1 rounded border border-amber-200 bg-white p-2 whitespace-pre-wrap text-stone-800">{section.content}</div>
                <p className="mt-1">Copy over anything you need. Saving replaces it with your text.</p>
              </div>
            )}
            <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={section.source === "intake" ? 2 : Math.min(20, Math.max(6, draft.split("\n").length + 2))} aria-label={section.title} className={`${inputCls} font-mono text-[13px]`} />
            <p className="text-xs text-stone-500">
              {section.source === "intake"
                ? "The client sees exactly this text. The wording around it is fixed."
                : "Markdown: blank line = new paragraph, \"- \" = bullet, \"1. \" = numbered. Remove [[NEEDS INPUT: …]] markers once filled."}
            </p>
            <div className="flex gap-2">
              <Button
                busy={busy === `save:${section.key}`}
                onClick={async () => {
                  if (await (section.source === "intake" && onSaveField ? onSaveField(draft) : onSave(draft))) setEditing(false);
                }}
              >
                Save section
              </Button>
              <Button variant="ghost" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <div className={`prose-proposal text-[15px] leading-relaxed ${isBusy ? "opacity-40" : ""}`} dangerouslySetInnerHTML={{ __html: markdownToHtml(section.content) }} />
        )}
      </div>

      {section.warnings.length > 0 && !editing && (
        <div className={`border-t px-4 py-2.5 text-xs ${section.warnings_acknowledged ? "border-stone-100 text-stone-500" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
          <p className="font-semibold">{section.warnings_acknowledged ? "Checked by salesperson" : "Confirm these before submitting:"}</p>
          <ul className="mt-1 list-disc pl-4">
            {section.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
          {!section.warnings_acknowledged && !locked && (
            <Button variant="secondary" className="mt-2" busy={busy === `ack:${section.key}`} disabled={!!busy} onClick={onAcknowledge}>
              I&apos;ve checked these and they&apos;re correct
            </Button>
          )}
        </div>
      )}
    </article>
  );
}

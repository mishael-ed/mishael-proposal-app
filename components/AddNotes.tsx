"use client";
import { useState } from "react";
import { FIELD_LABELS, MAX_MATERIAL_CHARS, mergeFiles } from "@/lib/intake";
import type { IntakeKey } from "@/lib/types";
import { ScanFile } from "./ScanFile";
import { TextFiles } from "./TextFiles";
import { Button, Card, inputCls } from "./ui";
import { VoiceNote } from "./VoiceNote";

export interface Added {
  changed: string[];
  filled: { field: IntakeKey; value: string; was: string | null }[];
  skipped: { field: IntakeKey; reason: string }[];
}

/** More information for a proposal that is already drafted: typed, spoken, scanned or from a file. */
export function AddNotes({ current, busy, disabled, onAdd }: { current: string | null; busy: boolean; disabled: boolean; onAdd: (text: string) => Promise<Added | null> }) {
  const [text, setText] = useState("");
  const [result, setResult] = useState<Added | null>(null);

  return (
    <Card title="Add more information">
      <p className="mb-4 text-sm text-stone-500">Add it below, check it, then update the proposal. Only the parts it affects are changed.</p>
      <div className="space-y-4">
        <ScanFile
          onText={(name, scanned) => {
            const merged = mergeFiles(text, [{ name, text: scanned }]);
            setText((t) => mergeFiles(t, [{ name, text: scanned }]).material);
            return merged.added ? `Added the text from "${name}" below. Check it.` : `"${name}" is already in the box.`;
          }}
        />
        <VoiceNote onText={(said) => setText((t) => (t.trim() ? `${t.trimEnd()}\n${said}` : said))} />
        <TextFiles
          onFiles={(files) => {
            const merged = mergeFiles(text, files);
            setText(merged.material);
            return `Added ${merged.added} file(s) below.`;
          }}
        />
        <label className="block text-xs font-semibold text-stone-700">
          What you&apos;re adding
          <textarea rows={5} value={text} onChange={(e) => {
            setText(e.target.value);
            setResult(null);
          }} placeholder="Type or paste, or use the options above…" className={`${inputCls} mt-1 font-normal`} />
        </label>
        <Button
          className="w-full"
          busy={busy}
          disabled={disabled || !text.trim()}
          onClick={async () => {
            const added = await onAdd(text);
            if (!added) return;
            setResult(added);
            setText("");
          }}
        >
          {busy ? "Updating the proposal…" : "Update proposal with this"}
        </Button>
        {result && (
          <div className="anim-pop-in rounded-md border border-emerald-200 bg-emerald-50 p-2 text-xs text-emerald-900" style={{ transformOrigin: "top left" }}>
            <p className="font-semibold">
              {result.changed.length || result.filled.length ? "Proposal updated. Check these:" : "Saved. Nothing in the proposal needed changing."}
            </p>
            <ul className="mt-1 list-disc pl-4">
              {result.filled.map((f) => (
                <li key={f.field}>
                  {FIELD_LABELS[f.field]}: “{f.value}”{f.was && <span className="text-stone-500"> (was “{f.was}”)</span>}
                </li>
              ))}
              {result.changed.length > 0 && <li>Sections changed: {result.changed.join(", ")}</li>}
            </ul>
          </div>
        )}
        {result?.skipped.map((s) => (
          <p key={s.field} className="text-xs font-medium text-amber-800">
            {FIELD_LABELS[s.field]} was in your text but couldn&apos;t be used: {s.reason}
          </p>
        ))}
      </div>
      {current && (
        <div className="mt-3 border-t border-stone-100 pt-3 text-xs">
          <p className="font-semibold text-stone-700">Information added to this proposal</p>
          <p className="mt-1 max-h-48 overflow-auto rounded-md border border-stone-200 bg-stone-50 p-2 whitespace-pre-wrap text-stone-700">{current}</p>
          <p className="mt-1 text-stone-500">
            {current.length.toLocaleString()} of {MAX_MATERIAL_CHARS.toLocaleString()} characters
          </p>
        </div>
      )}
    </Card>
  );
}

"use client";
import { useState } from "react";
import { FIELD_LABELS, MAX_MATERIAL_CHARS, mergeFiles } from "@/lib/intake";
import type { Intake, IntakeKey } from "@/lib/types";
import { ScanFile } from "./ScanFile";
import { TextFiles } from "./TextFiles";
import { Button, Card, inputCls } from "./ui";
import { VoiceNote } from "./VoiceNote";

export interface Added {
  changed: string[];
  found: { field: IntakeKey; value: string }[];
}

/** More information for a proposal that is already drafted: typed, spoken, scanned or from a file. */
export function AddNotes({
  current,
  busy,
  disabled,
  intake,
  onAdd,
  onUse,
}: {
  current: string | null;
  busy: boolean;
  disabled: boolean;
  intake: Intake;
  onAdd: (text: string) => Promise<Added | null>;
  onUse: (field: IntakeKey, value: string) => Promise<boolean>;
}) {
  const [found, setFound] = useState<Added["found"]>([]);
  const [text, setText] = useState("");
  const [result, setResult] = useState<string | null>(null);

  return (
    <Card title="Add more information">
      <p className="mb-2 text-xs text-stone-500">Add it below, check it, then update the proposal. Only the parts it affects are changed.</p>
      <div className="space-y-2">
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
          <textarea rows={5} value={text} onChange={(e) => (setText(e.target.value), setResult(null))} placeholder="Type or paste, or use the options above…" className={`${inputCls} mt-1 font-normal`} />
        </label>
        <Button
          className="w-full"
          busy={busy}
          disabled={disabled || !text.trim()}
          onClick={async () => {
            const added = await onAdd(text);
            if (!added) return;
            const { changed } = added;
            setFound(added.found);
            setText("");
            setResult(changed.length ? `Updated: ${changed.join(", ")}. Each has an Undo button.` : "Saved. Nothing in the proposal needed changing.");
          }}
        >
          {busy ? "Updating the proposal…" : "Update proposal with this"}
        </Button>
        {result && <p className="text-xs font-medium text-emerald-700">{result}</p>}
        {found
          .filter((f) => !intake[f.field])
          .map((f) => (
            <div key={f.field} className="rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
              <p>
                <strong>{FIELD_LABELS[f.field]}</strong> found in what you added: “{f.value}”
              </p>
              <Button variant="secondary" className="mt-1" disabled={disabled} onClick={() => onUse(f.field, f.value)}>
                Use this {f.field === "estimated_pricing" ? "price" : "timeline"}
              </Button>
            </div>
          ))}
        {(!intake.estimated_pricing || !intake.proposed_timeline) && (
          <p className="text-xs text-stone-500">Price and timeline are never filled in for you. Choose a found value, or use Edit on their sections.</p>
        )}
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

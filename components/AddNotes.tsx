"use client";
import { useState } from "react";
import { MAX_MATERIAL_CHARS, mergeFiles } from "@/lib/intake";
import { ScanFile } from "./ScanFile";
import { TextFiles } from "./TextFiles";
import { Button, Card, inputCls } from "./ui";
import { VoiceNote } from "./VoiceNote";

/** More information for a proposal that is already drafted: typed, spoken, scanned or from a file. */
export function AddNotes({ current, busy, disabled, onAdd }: { current: string | null; busy: boolean; disabled: boolean; onAdd: (text: string) => Promise<string[] | null> }) {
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
            const changed = await onAdd(text);
            if (!changed) return;
            setText("");
            setResult(changed.length ? `Updated: ${changed.join(", ")}. Each has an Undo button.` : "Saved. Nothing in the proposal needed changing.");
          }}
        >
          {busy ? "Updating the proposal…" : "Update proposal with this"}
        </Button>
        {result && <p className="text-xs font-medium text-emerald-700">{result}</p>}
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

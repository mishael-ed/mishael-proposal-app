"use client";
import { useState } from "react";
import { MAX_MATERIAL_CHARS, mergeFiles } from "@/lib/intake";
import { ScanFile } from "./ScanFile";
import { TextFiles } from "./TextFiles";
import { Button, Card, inputCls } from "./ui";
import { VoiceNote } from "./VoiceNote";

/** More information for a proposal that is already drafted: typed, spoken, scanned or from a file. */
export function AddNotes({ current, busy, onAdd }: { current: string | null; busy: boolean; onAdd: (text: string) => Promise<boolean> }) {
  const [text, setText] = useState("");
  const [added, setAdded] = useState(false);

  return (
    <Card title="Add more information">
      <p className="mb-2 text-xs text-stone-500">Nothing the client reads changes until you regenerate a section or edit it.</p>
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
        <textarea rows={5} value={text} onChange={(e) => (setText(e.target.value), setAdded(false))} aria-label="More information" placeholder="Type or paste, or use the options above…" className={inputCls} />
        <Button
          className="w-full"
          busy={busy}
          disabled={!text.trim()}
          onClick={async () => {
            if (await onAdd(text)) {
              setText("");
              setAdded(true);
            }
          }}
        >
          Add to this proposal
        </Button>
        {added && <p className="text-xs font-medium text-emerald-700">Added. Now click Regenerate… on the sections that should use it.</p>}
      </div>
      {current && (
        <details className="mt-3 text-xs">
          <summary className="cursor-pointer text-stone-600">
            Notes on this proposal ({current.length.toLocaleString()} of {MAX_MATERIAL_CHARS.toLocaleString()} characters)
          </summary>
          <p className="mt-1 max-h-48 overflow-auto rounded-md border border-stone-200 bg-stone-50 p-2 whitespace-pre-wrap text-stone-700">{current}</p>
        </details>
      )}
    </Card>
  );
}

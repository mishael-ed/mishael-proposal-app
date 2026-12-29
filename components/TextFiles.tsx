"use client";
import { useState, type ChangeEvent } from "react";
import { looksBinary } from "@/lib/intake";

/** Reads .txt / .md / .csv / .vtt files in the browser. Anything else is pointed to the scanner. */
export function TextFiles({ onFiles }: { onFiles: (files: { name: string; text: string }[]) => string }) {
  const [note, setNote] = useState<string | null>(null);

  const read = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = "";
    const parts: { name: string; text: string }[] = [];
    for (const f of files) {
      if (!/\.(txt|md|csv|vtt)$/i.test(f.name) && !f.type.startsWith("text/")) return setNote(`"${f.name}" isn't a text file. Scan a photo or PDF instead (Word files aren't read).`);
      const text = await f.text();
      if (!text.trim()) return setNote(`"${f.name}" is empty, so nothing was added.`);
      if (looksBinary(text)) return setNote(`"${f.name}" isn't readable text, so nothing was added.`);
      parts.push({ name: f.name, text });
    }
    if (parts.length) setNote(onFiles(parts));
  };

  return (
    <div>
      <label className="cursor-pointer text-xs text-stone-500 underline">
        Add .txt / .md / .vtt files
        <input type="file" accept=".txt,.md,.csv,.vtt,text/*" multiple onChange={read} className="hidden" />
      </label>
      {note && <p className="mt-1 text-xs text-stone-600">{note}</p>}
    </div>
  );
}

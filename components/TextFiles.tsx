"use client";
import { useState, type ChangeEvent } from "react";
import { looksBinary } from "@/lib/intake";
import { tileCls, TileIcon, TileText, tileIcon } from "./ui";

/** Reads .txt / .md / .csv / .vtt files in the browser. Anything else is pointed to the scanner. */
export function TextFiles({ onFiles }: { onFiles: (files: { name: string; text: string }[]) => string }) {
  const [note, setNote] = useState<string | null>(null);
  const [reading, setReading] = useState<string | null>(null);

  const read = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = "";
    const parts: { name: string; text: string }[] = [];
    const stop = (message: string) => (setReading(null), setNote(message));
    setNote(null);
    for (const [i, f] of files.entries()) {
      setReading(`Reading file ${i + 1} of ${files.length}: ${f.name}`);
      if (!/\.(txt|md|csv|vtt)$/i.test(f.name) && !f.type.startsWith("text/")) return stop(`"${f.name}" isn't a text file. Scan a photo or PDF instead (Word files aren't read).`);
      const text = await f.text();
      if (!text.trim()) return stop(`"${f.name}" is empty, so nothing was added.`);
      if (looksBinary(text)) return stop(`"${f.name}" isn't readable text, so nothing was added.`);
      parts.push({ name: f.name, text });
    }
    setReading(null);
    if (parts.length) setNote(onFiles(parts));
  };

  return (
    <div>
      <label className={tileCls}>
        <TileIcon>{tileIcon("M7 3h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM14 3v5h5M9 13h6M9 17h6")}</TileIcon>
        <TileText title="Add text files" hint="A .txt, .md or .vtt transcript or notes." />
        <input type="file" accept=".txt,.md,.csv,.vtt,text/*" multiple onChange={read} className="hidden" />
      </label>
      {reading && <p role="status" className="mt-2 text-xs font-medium text-stone-700">{reading}…</p>}
      {note && <p className="anim-fade-up mt-2 text-xs text-stone-600">{note}</p>}
    </div>
  );
}

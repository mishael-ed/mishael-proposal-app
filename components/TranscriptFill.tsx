"use client";
import { useState } from "react";
import { api, type ApiError } from "@/lib/client";
import { FIELD_LABELS, mergeFiles } from "@/lib/intake";
import type { Suggestion } from "@/lib/transcript";
import type { IntakeKey } from "@/lib/types";
import { ScanFile } from "./ScanFile";
import { TextFiles } from "./TextFiles";
import { Button, Card, ErrorBox, inputCls } from "./ui";
import { VoiceNote } from "./VoiceNote";

/**
 * Reads call notes (typed, scanned, spoken or from a file) and offers intake values, each with the line it came from.
 * Ordinary fields are filled if empty; price and timeline wait for a click.
 */
export function TranscriptFill({ form, material, onFill }: { form: Record<IntakeKey, string>; material: string; onFill: (values: Partial<Record<IntakeKey, string>>, confirmed?: IntakeKey) => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [result, setResult] = useState<Suggestion[] | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const offer = async (text: string) => {
    setError(null);
    setResult(null);
    setNote(null);
    setBusy(true);
    const r = await api<{ suggestions: Suggestion[] }>("/api/transcript", { method: "POST", body: { text } });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setResult(r.data.suggestions);
    onFill(Object.fromEntries(r.data.suggestions.filter((s) => !s.needsConfirm && !form[s.field].trim()).map((s) => [s.field, s.value])));
  };

  // Added to whatever is there, so a photo, a voice note and a file can be combined.
  const add = (name: string, more: string) => {
    if (!text.trim()) {
      setText(more);
      return `Added the text from "${name}" below.`;
    }
    const merged = mergeFiles(text, [{ name, text: more }]);
    setText((t) => mergeFiles(t, [{ name, text: more }]).material);
    return merged.added ? `Added the text from "${name}" below.` : `"${name}" is already in the box.`;
  };

  return (
    <Card title="Fill the form from your notes (optional)">
      <p className="mb-2 text-xs text-stone-500">
        A call transcript, a photo or PDF of notes, or a voice note. Only what it says is offered, with the line it came from. Anything it doesn&apos;t say stays blank.
      </p>
      <div className="mb-3 grid gap-3 sm:grid-cols-2">
        <ScanFile onText={add} />
        <VoiceNote onText={(said) => setText((t) => (t.trim() ? `${t.trimEnd()}\n${said}` : said))} />
      </div>
      <textarea aria-label="Notes to fill the form from" rows={5} value={text} onChange={(e) => setText(e.target.value)} className={inputCls} placeholder="Paste a transcript or notes, or use the options above…" />
      <div className="mt-2">
        <TextFiles onFiles={(files) => files.map((f) => add(f.name, f.text)).join(" ")} />
      </div>
      <Button type="button" className="mt-3" busy={busy} disabled={!text.trim()} onClick={() => offer(text)}>
        {busy ? "Reading…" : "Fill the form from this"}
      </Button>
      {!!material.trim() && (
        <Button type="button" variant="secondary" className="mt-3 ml-2" disabled={busy} onClick={() => offer(material)}>
          Use my supporting material
        </Button>
      )}
      {note && <p className="mt-2 text-xs font-medium text-red-700">{note}</p>}
      {error && <div className="mt-3"><ErrorBox error={error} title="Couldn't read your notes" /></div>}
      {result && !result.length && <p className="mt-2 text-sm text-stone-600">Nothing could be traced to your notes, so no fields were filled.</p>}
      {!!result?.length && (
        <ul className="mt-3 space-y-3 text-sm">
          {result.map((s) => (
            <li key={s.field} className="rounded-md border border-stone-200 p-3">
              <p className="font-medium">
                {FIELD_LABELS[s.field]}: <span className="font-normal">{s.value}</span>
              </p>
              {s.sources.map((l) => (
                <p key={l.n} className="mt-1 text-xs text-stone-500">
                  Line {l.n}
                  {l.at ? ` (${l.at})` : ""}: “{l.text}”
                </p>
              ))}
              {s.note && <p className="mt-1 text-xs font-medium text-amber-800">{s.note}</p>}
              {form[s.field] === s.value ? (
                <p className="mt-1 text-xs font-medium text-emerald-700">In the form</p>
              ) : (
                <Button type="button" variant="secondary" className="mt-2" onClick={() => onFill({ [s.field]: s.value }, s.needsConfirm ? s.field : undefined)}>
                  {s.needsConfirm ? `Confirm and use this ${s.field === "estimated_pricing" ? "price" : "timeline"}` : "Replace what I typed"}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

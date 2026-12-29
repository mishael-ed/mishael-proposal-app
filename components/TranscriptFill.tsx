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

const NEWEST_WINS: IntakeKey[] = ["client_name", "client_email", "date_of_call", "proposed_timeline", "estimated_pricing"];

export interface Reader {
  busy: boolean;
  error: ApiError | null;
  result: Suggestion[] | null;
  /** What was in the form before a newer value replaced it. */
  was: Partial<Record<IntakeKey, string>>;
  /** Reads the text and fills the form. Resolves with how many fields were found, or null if it couldn't be read. */
  read: (text: string) => Promise<number | null>;
}

/**
 * Reads call notes (typed, scanned, spoken or from a file) and offers intake values, each with the line it came from.
 * Name, email, date, price and timeline take the newest value; other fields are filled if empty.
 */
export function useNotesReader(form: Record<IntakeKey, string>, onFill: (values: Partial<Record<IntakeKey, string>>) => void): Reader {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [result, setResult] = useState<Suggestion[] | null>(null);
  const [was, setWas] = useState<Partial<Record<IntakeKey, string>>>({});

  const read = async (text: string) => {
    setError(null);
    setResult(null);
    setBusy(true);
    const r = await api<{ suggestions: Suggestion[] }>("/api/transcript", { method: "POST", body: { text } });
    setBusy(false);
    if (!r.ok) {
      setError(r.error);
      return null;
    }
    setResult(r.data.suggestions);
    const fill = r.data.suggestions.filter((s) => NEWEST_WINS.includes(s.field) || !form[s.field].trim());
    setWas(Object.fromEntries(fill.filter((s) => form[s.field].trim() && form[s.field] !== s.value).map((s) => [s.field, form[s.field]])));
    onFill(Object.fromEntries(fill.map((s) => [s.field, s.value])));
    return fill.length;
  };
  return { busy, error, result, was, read };
}

export function TranscriptFill({
  form,
  material,
  text,
  setText,
  reader,
  onFill,
}: {
  form: Record<IntakeKey, string>;
  material: string;
  text: string;
  setText: (update: string | ((t: string) => string)) => void;
  reader: Reader;
  onFill: (values: Partial<Record<IntakeKey, string>>) => void;
}) {
  const { busy, error, result, was } = reader;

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
    <Card title="Your notes">
      <p className="mb-2 text-xs text-stone-500">
        A call transcript, a photo or PDF of notes, or a voice note. Only what it says is used. Anything it doesn&apos;t say stays blank. Your notes stay here until you clear them.
      </p>
      <div className="mb-3 grid gap-3 sm:grid-cols-2">
        <ScanFile onText={add} />
        <VoiceNote onText={(said) => setText((t) => (t.trim() ? `${t.trimEnd()}\n${said}` : said))} />
      </div>
      <textarea aria-label="Notes to fill the form from" rows={5} value={text} onChange={(e) => setText(e.target.value)} className={inputCls} placeholder="Paste a transcript or notes, or use the options above…" />
      <div className="mt-2">
        <TextFiles onFiles={(files) => files.map((f) => add(f.name, f.text)).join(" ")} />
      </div>
      {!!material.trim() && (
        <Button type="button" variant="secondary" className="mt-3 ml-2" disabled={busy} onClick={() => reader.read(material)}>
          Fill the form from my supporting material
        </Button>
      )}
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
                <p className="mt-1 text-xs font-medium text-emerald-700">In the form{was[s.field] ? ` (was: ${was[s.field]})` : ""}</p>
              ) : (
                <Button type="button" variant="secondary" className="mt-2" onClick={() => onFill({ [s.field]: s.value })}>
                  Replace what I typed
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

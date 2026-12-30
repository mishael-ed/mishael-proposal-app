"use client";
import { useState } from "react";
import { api, type ApiError } from "@/lib/client";
import { FIELD_LABELS, mergeFiles } from "@/lib/intake";
import type { Suggestion } from "@/lib/transcript";
import type { IntakeKey } from "@/lib/types";
import { Progress } from "./Progress";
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
  read: (text: string, canReplace?: (field: IntakeKey) => boolean) => Promise<number | null>;
  /** Forgets the last result, for when a different proposal is started. */
  reset: () => void;
}

/**
 * Reads call notes (typed, scanned, spoken or from a file) and offers intake values, each with the line it came from.
 * Name, email, date, price and timeline take the newest value; other fields are filled if empty, or if they still hold what earlier notes filled in (so old notes can't leave stale text behind). Anything the person typed themselves is kept.
 */
export function useNotesReader(form: Record<IntakeKey, string>, onFill: (values: Partial<Record<IntakeKey, string>>) => void): Reader {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [result, setResult] = useState<Suggestion[] | null>(null);
  const [was, setWas] = useState<Partial<Record<IntakeKey, string>>>({});

  const read = async (text: string, canReplace?: (field: IntakeKey) => boolean) => {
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
    const fill = r.data.suggestions.filter((s) => NEWEST_WINS.includes(s.field) || !form[s.field].trim() || !!canReplace?.(s.field));
    setWas(Object.fromEntries(fill.filter((s) => form[s.field].trim() && form[s.field] !== s.value).map((s) => [s.field, form[s.field]])));
    onFill(Object.fromEntries(fill.map((s) => [s.field, s.value])));
    return fill.length;
  };
  const reset = () => {
    setError(null);
    setResult(null);
    setWas({});
  };
  return { busy, error, result, was, read, reset };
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
    <Card className="!p-6">
      <p className="mb-5 text-sm text-stone-500">
        Add a call transcript, a photo or PDF of notes, or a voice note. Only what it says is used, and anything it doesn&apos;t say stays blank. Check the text before you continue.
      </p>
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <ScanFile onText={add} />
        <VoiceNote onText={(said) => setText((t) => (t.trim() ? `${t.trimEnd()}\n${said}` : said))} />
        <TextFiles onFiles={(files) => files.map((f) => add(f.name, f.text)).join(" ")} />
      </div>
      <label className="mb-1.5 block text-sm font-medium text-stone-800" htmlFor="notes-box">
        Your notes
      </label>
      <textarea id="notes-box" aria-label="Notes to fill the form from" rows={7} value={text} onChange={(e) => setText(e.target.value)} className={inputCls} placeholder="Paste a transcript or notes, or use the options above…" />
      <p className="mt-2 text-xs text-stone-500">They stay here until you clear them or start a different proposal.</p>
      {!!material.trim() && (
        <Button type="button" variant="secondary" className="mt-3 ml-2" disabled={busy} onClick={() => reader.read(material)}>
          Fill the form from my supporting material
        </Button>
      )}
      {busy && <Progress className="mt-4" label="Claude is reading your notes and filling in the form…" usual={7} />}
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

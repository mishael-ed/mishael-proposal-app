"use client";
import { useState, type ChangeEvent } from "react";
import { api, type ApiError } from "@/lib/client";
import { FIELD_LABELS } from "@/lib/intake";
import type { Suggestion } from "@/lib/transcript";
import type { IntakeKey } from "@/lib/types";
import { Button, Card, ErrorBox } from "./ui";

/**
 * Reads a call transcript and offers intake values, each with the line it came from.
 * Ordinary fields are filled if empty; price and timeline wait for a click.
 */
export function TranscriptFill({ form, material, onFill }: { form: Record<IntakeKey, string>; material: string; onFill: (values: Partial<Record<IntakeKey, string>>, confirmed?: IntakeKey) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [result, setResult] = useState<Suggestion[] | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const read = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    setResult(null);
    setNote(null);
    if (!/\.(txt|vtt)$/i.test(file.name)) return setNote(`"${file.name}" isn't a .txt or .vtt transcript. Audio and video aren't read.`);
    await offer(await file.text());
  };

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

  return (
    <Card title="Fill from call transcript (optional)">
      <p className="mb-2 text-xs text-stone-500">Upload a .txt or .vtt transcript. Only what was said is offered, with its line. Anything not said stays blank.</p>
      <label className={`inline-block cursor-pointer rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-stone-50 ${busy ? "pointer-events-none opacity-60" : ""}`}>
        {busy ? "Reading the transcript…" : "Choose transcript"}
        <input type="file" accept=".txt,.vtt,text/plain,text/vtt" onChange={read} className="hidden" />
      </label>
      {material.trim() && (
        <Button type="button" variant="secondary" className="ml-2" disabled={busy} onClick={() => offer(material)}>
          Use my supporting material
        </Button>
      )}
      {note && <p className="mt-2 text-xs font-medium text-red-700">{note}</p>}
      {error && <div className="mt-3"><ErrorBox error={error} title="Couldn't read the transcript" /></div>}
      {result && !result.length && <p className="mt-2 text-sm text-stone-600">Nothing could be traced to the transcript, so no fields were filled.</p>}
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

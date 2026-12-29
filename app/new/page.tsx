"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { AppShell } from "@/components/AppShell";
import { DatePicker } from "@/components/DatePicker";
import { useUser } from "@/components/useUser";
import { Button, Card, ErrorBox, Field, inputCls } from "@/components/ui";
import { TranscriptFill } from "@/components/TranscriptFill";
import { ScanFile } from "@/components/ScanFile";
import { VoiceNote } from "@/components/VoiceNote";
import { api, type ApiError } from "@/lib/client";
import { readDraft, saveDraft } from "@/lib/form-draft";
import { FIELD_LABELS, looksBinary, MAX_MATERIAL_CHARS, mergeFiles, REQUIRED_TO_GENERATE } from "@/lib/intake";
import { COMPLETE_SAMPLE, MATERIAL_SAMPLE_INTAKE, MATERIAL_SAMPLE_TEXT, MISSING_INFO_SAMPLE } from "@/lib/samples";
import { INTAKE_KEYS, type Intake, type IntakeKey, type Proposal } from "@/lib/types";

const HINTS: Partial<Record<IntakeKey, string>> = {
  client_needs_summary: "The problem in the client's own terms. What hurts today?",
  project_scope: "What they want built or delivered.",
  goals_and_objectives: "Outcomes they care about, such as revenue, time saved or fewer errors.",
  recommended_services: "What we propose to deliver. Separate items with ; or new lines.",
  proposed_timeline: "Copied into the proposal exactly as written.",
  estimated_pricing: "Copied into the proposal exactly as written. The AI never writes or changes prices.",
};
const LONG: IntakeKey[] = ["client_needs_summary", "project_scope", "goals_and_objectives", "recommended_services"];

const empty = Object.fromEntries(INTAKE_KEYS.map((k) => [k, ""])) as Record<IntakeKey, string>;
const toForm = (i: Intake) => Object.fromEntries(INTAKE_KEYS.map((k) => [k, i[k] ?? ""])) as Record<IntakeKey, string>;

export default function NewProposal() {
  const router = useRouter();
  const user = useUser();
  const [form, setForm] = useState(empty);
  const [material, setMaterial] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [fileNote, setFileNote] = useState<string | null>(null);
  // Which values came from a transcript, and which price or timeline the salesperson confirmed.
  const [fromCall, setFromCall] = useState<Partial<Record<IntakeKey, string>>>({});
  const [confirmed, setConfirmed] = useState<IntakeKey[]>([]);

  const set = (k: IntakeKey) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value });
  const fieldErr = (k: string) => error?.fields?.[k];
  const missingRecommended = INTAKE_KEYS.filter((k) => !REQUIRED_TO_GENERATE.includes(k) && !form[k].trim());
  // The salesperson is the signed-in account; the server sets it whatever the form says.
  const values = { ...form, salesperson_name: user?.name ?? "" };

  // What was typed comes back after a closed tab or an expired session. Restore once, then keep saving.
  const [restored, setRestored] = useState(false);
  const email = user?.email;
  useEffect(() => {
    if (!email || restored) return;
    const t = setTimeout(() => {
      const d = readDraft(localStorage, email);
      if (d) {
        setForm({ ...empty, ...d.form });
        setMaterial(d.material);
      }
      setRestored(true);
    });
    return () => clearTimeout(t);
  }, [email, restored]);
  useEffect(() => {
    if (email && restored) saveDraft(localStorage, email, { form, material });
  }, [email, restored, form, material]);
  const clear = () => {
    setForm(empty);
    setMaterial("");
    setFromCall({});
    setConfirmed([]);
  };

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = "";
    const parts: { name: string; text: string }[] = [];
    for (const f of files) {
      if (!/\.(txt|md|csv)$/i.test(f.name) && !f.type.startsWith("text/")) {
        setFileNote(`"${f.name}" isn't a text file. Paste its relevant parts instead (PDF and Word aren't read).`);
        return;
      }
      const text = await f.text();
      if (!text.trim()) return setFileNote(`"${f.name}" is empty, so nothing was added.`);
      if (looksBinary(text)) return setFileNote(`"${f.name}" isn't readable text, so nothing was added.`);
      parts.push({ name: f.name, text });
    }
    const merged = mergeFiles(material, parts);
    setMaterial(merged.material);
    setFileNote(`Added ${merged.added} file(s).${merged.duplicates.length ? ` Skipped ${merged.duplicates.join(", ")}: already added.` : ""}`);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const r = await api<{ proposal: Proposal; existing: boolean }>("/api/proposals", {
      method: "POST",
      body: {
        intake: values,
        supporting_material: material,
        // A value edited afterwards is the salesperson's own, so it no longer counts as from the call.
        transcript: { filled: Object.keys(fromCall).filter((k) => fromCall[k as IntakeKey] === form[k as IntakeKey]), confirmed },
      },
    });
    if (!r.ok) {
      setBusy(false);
      setError(r.error);
      // A failed generation still created a record; take the user to it so they can retry.
      if (r.error.proposal_id && email) saveDraft(localStorage, email, { form: empty, material: "" });
      if (r.error.proposal_id) router.push(`/proposals/${r.error.proposal_id}`);
      return;
    }
    if (email) saveDraft(localStorage, email, { form: empty, material: "" });
    router.push(`/proposals/${r.data.proposal.id}${r.data.existing ? "?existing=1" : ""}`);
  };

  if (user?.role === "manager") {
    return (
      <AppShell>
        <Card>
          <p className="text-sm">Proposals are written by salespeople. As a manager, you review and approve them from the proposal log.</p>
        </Card>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-5">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">New proposal</h1>
            <p className="text-sm text-stone-500">
              Fill in what you learned on the discovery call. Anything you leave blank is marked as a gap in the draft, not guessed.
            </p>
          </div>

          <TranscriptFill
            form={form}
            material={material}
            onFill={(found, confirmedKey) => {
              setForm((f) => ({ ...f, ...found }));
              setFromCall((c) => ({ ...c, ...found }));
              if (confirmedKey) setConfirmed((c) => [...new Set([...c, confirmedKey])]);
            }}
          />

          <Card title="Client and call">
            <div className="grid gap-4 sm:grid-cols-2">
              {(["client_name", "client_email", "company_name", "date_of_call", "salesperson_name"] as IntakeKey[]).map((k) => (
                <Field key={k} label={FIELD_LABELS[k]} required={REQUIRED_TO_GENERATE.includes(k)} error={fieldErr(k)} hint={HINTS[k]}>
                  {k === "date_of_call" ? (
                    <DatePicker value={form[k]} onChange={(v) => setForm((f) => ({ ...f, date_of_call: v }))} />
                  ) : (
                    <input
                      type={k === "client_email" ? "email" : "text"}
                      value={values[k]}
                      onChange={set(k)}
                      readOnly={k === "salesperson_name"}
                      className={`${inputCls} read-only:bg-stone-100 read-only:text-stone-500`}
                    />
                  )}
                </Field>
              ))}
            </div>
          </Card>

          <Card title="What they need">
            <div className="space-y-4">
              {(["client_needs_summary", "project_scope", "goals_and_objectives", "recommended_services", "proposed_timeline", "estimated_pricing"] as IntakeKey[]).map(
                (k) => (
                  <Field key={k} label={FIELD_LABELS[k]} required={REQUIRED_TO_GENERATE.includes(k)} error={fieldErr(k)} hint={HINTS[k]}>
                    {LONG.includes(k) ? (
                      <textarea rows={3} value={form[k]} onChange={set(k)} className={inputCls} />
                    ) : (
                      <input value={form[k]} onChange={set(k)} className={inputCls} />
                    )}
                  </Field>
                ),
              )}
            </div>
          </Card>

          <Card title="Supporting material (optional)">
            <p className="mb-2 text-xs text-stone-500">
              Call notes, an old proposal, internal context. Claude uses the relevant parts and tells you what it used. Text only, up to{" "}
              {MAX_MATERIAL_CHARS.toLocaleString()} characters.
            </p>
            <div className="mb-3 grid gap-3 sm:grid-cols-2">
              <ScanFile
                onText={(name, text) => {
                  const merged = mergeFiles(material, [{ name, text }]);
                  // Added to whatever is there now, in case something was typed while it was reading.
                  setMaterial((m) => mergeFiles(m, [{ name, text }]).material);
                  return merged.added ? `Added the text from "${name}" below.` : `"${name}" is already in the box.`;
                }}
              />
              <VoiceNote onText={(said) => setMaterial((m) => (m && !m.endsWith("\n") ? `${m} ${said}` : `${m}${said}`))} />
            </div>
            <textarea rows={8} value={material} onChange={(e) => setMaterial(e.target.value)} className={inputCls} placeholder="Paste notes here…" />
            <div className="mt-2 flex items-center justify-between text-xs text-stone-500">
              <label className="cursor-pointer underline">
                Add .txt / .md files
                <input type="file" accept=".txt,.md,.csv,text/*" multiple onChange={onFile} className="hidden" />
              </label>
              <span className={material.length > MAX_MATERIAL_CHARS ? "font-semibold text-red-700" : ""}>
                {material.length.toLocaleString()} / {MAX_MATERIAL_CHARS.toLocaleString()}
              </span>
            </div>
            {fileNote && <p className="mt-1 text-xs text-stone-600">{fileNote}</p>}
            {fieldErr("supporting_material") && <p className="mt-1 text-xs font-medium text-red-700">{fieldErr("supporting_material")}</p>}
          </Card>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
          <Card title="Generate">
            {missingRecommended.length > 0 ? (
              <div className="mb-3 rounded-md bg-amber-50 p-3 text-xs text-amber-900">
                <p className="font-semibold">Not provided yet: these will be marked as gaps</p>
                <ul className="mt-1 list-disc pl-4">
                  {missingRecommended.map((k) => (
                    <li key={k}>{FIELD_LABELS[k]}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="mb-3 text-xs text-emerald-700">All fields filled in.</p>
            )}
            {error && <div className="mb-3"><ErrorBox error={error} title="Couldn't generate" /></div>}
            <Button type="submit" busy={busy} className="w-full py-2">
              {busy ? "Claude is drafting… (up to a minute)" : "Generate draft proposal"}
            </Button>
            <p className="mt-2 text-xs text-stone-500">
              Nothing is sent to the client. You&apos;ll review and edit the draft, then a second person approves it.
            </p>
          </Card>
          <button type="button" onClick={clear} className="text-xs text-stone-500 underline">
            Clear the form
          </button>
          <Card title="Samples for testing">
            <div className="flex flex-col gap-2">
              <Button type="button" variant="secondary" onClick={() => (setForm(toForm(COMPLETE_SAMPLE)), setMaterial(""))}>
                Complete intake
              </Button>
              <Button type="button" variant="secondary" onClick={() => (setForm(toForm(MISSING_INFO_SAMPLE)), setMaterial(""))}>
                Missing information
              </Button>
              <Button type="button" variant="secondary" onClick={() => (setForm(toForm(MATERIAL_SAMPLE_INTAKE)), setMaterial(MATERIAL_SAMPLE_TEXT))}>
                With supporting material
              </Button>
            </div>
          </Card>
        </aside>
      </form>
    </AppShell>
  );
}

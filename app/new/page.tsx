"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { DatePicker } from "@/components/DatePicker";
import { useUser } from "@/components/useUser";
import { Button, Card, ErrorBox, Field, inputCls } from "@/components/ui";
import { TextFiles } from "@/components/TextFiles";
import { TranscriptFill, useNotesReader } from "@/components/TranscriptFill";
import { ScanFile } from "@/components/ScanFile";
import { VoiceNote } from "@/components/VoiceNote";
import { confirmDialog } from "@/components/confirm";
import { api, type ApiError } from "@/lib/client";
import { readDraft, saveDraft } from "@/lib/form-draft";
import { FIELD_LABELS, MAX_MATERIAL_CHARS, mergeFiles, REQUIRED_TO_GENERATE } from "@/lib/intake";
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
type Screen = "choose" | "notes" | "form";
const CLIENT_KEYS: string[] = ["client_name", "client_email", "company_name", "date_of_call", "salesperson_name"];
const NEEDS_KEYS: string[] = ["client_needs_summary", "project_scope", "goals_and_objectives", "recommended_services", "proposed_timeline", "estimated_pricing"];
/** Which form step holds a field, so an error can take the person to it. */
const stepOf = (field: string) => (CLIENT_KEYS.includes(field) ? 0 : NEEDS_KEYS.includes(field) ? 1 : 2);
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
  // Which values were read from call notes.
  const [fromCall, setFromCall] = useState<Partial<Record<IntakeKey, string>>>({});
  // Where the person is: the first choice, the notes screen, or one of the three form steps.
  // The notes stay where they were left, and so does what they were last read into the form.
  const [notes, setNotes] = useState("");
  const [notesRead, setNotesRead] = useState("");
  const [filledNote, setFilledNote] = useState<string | null>(null);
  const reader = useNotesReader(form, (found) => {
    setForm((f) => ({ ...f, ...found }));
    setFromCall((c) => ({ ...c, ...found }));
  });
  const [screen, setScreen] = useState<Screen>("choose");
  const [step, setStep] = useState(0);
  const [via, setVia] = useState<"choose" | "notes">("choose");
  const [dir, setDir] = useState<"forward" | "back">("forward");
  const go = (to: Screen, toStep = 0, from?: "choose" | "notes") => {
    setDir(to === "choose" || (to === "form" && toStep < step && screen === "form") ? "back" : "forward");
    if (from) setVia(from);
    setScreen(to);
    setStep(toStep);
  };
  const own = (k: IntakeKey) => (fromCall[k] !== undefined && fromCall[k] === form[k] ? " ring-1 ring-emerald-300 bg-emerald-50/40" : "");

  const set = (k: IntakeKey) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value });
  const fieldErr = (k: string) => error?.fields?.[k];
  const missingRecommended = INTAKE_KEYS.filter((k) => !REQUIRED_TO_GENERATE.includes(k) && !form[k].trim());
  // The salesperson is the signed-in account; the server sets it whatever the form says.
  const values = { ...form, salesperson_name: user?.name ?? "" };
  // The draft can't be started until what it is written from is in. This also saves an AI call that would only guess.
  const needed = REQUIRED_TO_GENERATE.filter((k) => !values[k].trim());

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
        setNotes(d.notes ?? "");
        setNotesRead(d.notesRead ?? "");
      }
      setRestored(true);
    });
    return () => clearTimeout(t);
  }, [email, restored]);
  useEffect(() => {
    if (email && restored) saveDraft(localStorage, email, { form, material, notes, notesRead });
  }, [email, restored, form, material, notes, notesRead]);
  /** Starting a new proposal forgets the old one's notes and answers. Only "carry on" keeps them. */
  const startFresh = () => {
    setForm(empty);
    setMaterial("");
    setNotes("");
    setNotesRead("");
    setFilledNote(null);
    setFromCall({});
    setError(null);
    reader.reset();
  };
  const startOver = async () => {
    const ok = await confirmDialog({ title: "Clear the form and start over?", message: "Everything you have typed or filled in from notes will be removed.", confirmLabel: "Clear it", cancelLabel: "Keep it", danger: true });
    if (!ok) return;
    startFresh();
    go("form", 0);
  };
  const clear = () => {
    setForm(empty);
    setMaterial("");
    setNotes("");
    setNotesRead("");
    setFilledNote(null);
    setFromCall({});
    go("choose");
  };

  // Pressing Enter only moves to the next step. A proposal is only started by clicking Generate.
  const onFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (step < 2) go("form", step + 1);
  };
  const generate = async () => {
    setBusy(true);
    setError(null);
    const r = await api<{ proposal: Proposal; existing: boolean }>("/api/proposals", {
      method: "POST",
      body: {
        intake: values,
        supporting_material: material,
        // A value edited afterwards is the salesperson's own, so it no longer counts as from the call.
        transcript: { filled: Object.keys(fromCall).filter((k) => fromCall[k as IntakeKey] === form[k as IntakeKey]) },
      },
    });
    if (!r.ok) {
      setBusy(false);
      setError(r.error);
      const bad = Object.keys(r.error.fields ?? {});
      if (bad.length) {
        setScreen("form");
        setStep(Math.min(...bad.map(stepOf)));
      }
      // A failed generation still created a record; take the user to it so they can retry.
      if (r.error.proposal_id && email) saveDraft(localStorage, email, { form: empty, material: "", notes: "", notesRead: "" });
      if (r.error.proposal_id) router.push(`/proposals/${r.error.proposal_id}`);
      return;
    }
    if (email) saveDraft(localStorage, email, { form: empty, material: "", notes: "", notesRead: "" });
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

  const hasForm = !!material.trim() || INTAKE_KEYS.some((k) => k !== "salesperson_name" && form[k].trim());
  const draftExists = hasForm || !!notes.trim();
  // Reads the notes into the form, then moves on. Notes already read are not read again, so hand edits are not overwritten.
  const continueFromNotes = async () => {
    setFilledNote(null);
    if (notes.trim() && notes !== notesRead) {
      const found = await reader.read(notes);
      if (found === null) return;
      setNotesRead(notes);
      setFilledNote(
        found
          ? `We filled in ${found} field${found === 1 ? "" : "s"} from your notes. They are highlighted in green. Check them, and change anything that is wrong.`
          : "Nothing in your notes could be matched to a field, so nothing was filled in. Fill the form in yourself.",
      );
    }
    go("form", 0, "notes");
  };
  const sample = (intake: Intake, text = "") => {
    startFresh();
    setForm(toForm(intake));
    setMaterial(text);
    go("form", 2, "choose");
  };
  const anim = dir === "forward" ? "anim-step-forward" : "anim-step-back";

  const fields = (keys: IntakeKey[], long: IntakeKey[] = LONG) =>
    keys.map((k) => (
      <Field key={k} label={FIELD_LABELS[k]} required={REQUIRED_TO_GENERATE.includes(k)} error={fieldErr(k)} hint={HINTS[k]}>
        {k === "date_of_call" ? (
          <DatePicker value={form[k]} onChange={(v) => setForm((f) => ({ ...f, date_of_call: v }))} />
        ) : long.includes(k) ? (
          <textarea rows={3} value={form[k]} onChange={set(k)} className={inputCls + own(k)} />
        ) : (
          <input
            type={k === "client_email" ? "email" : "text"}
            value={values[k]}
            onChange={set(k)}
            readOnly={k === "salesperson_name"}
            className={`${inputCls} read-only:bg-stone-100 read-only:text-stone-500${own(k)}`}
          />
        )}
      </Field>
    ));

  return (
    <AppShell>
      <form onSubmit={onFormSubmit} className="mx-auto max-w-3xl">
        {screen === "choose" && (
          <div key="choose" className={anim}>
            <h1 className="text-2xl font-semibold tracking-tight">New proposal</h1>
            <p className="mt-1 text-sm text-stone-500">How would you like to start?</p>

            {draftExists && (
              <button type="button" onClick={() => (hasForm ? go("form", 0, "choose") : go("notes", 0, "choose"))} className="lift mt-5 flex w-full items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-left">
                <span>
                  <span className="block font-semibold text-amber-950">Carry on with your unfinished proposal</span>
                  <span className="block text-sm text-amber-900">{form.company_name.trim() ? `For ${form.company_name.trim()}. ` : ""}What you typed was kept. Starting something new below clears it.</span>
                </span>
                <span aria-hidden="true" className="text-xl text-amber-900">→</span>
              </button>
            )}

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <button type="button" onClick={() => (startFresh(), go("form", 0, "choose"))} className="lift group flex flex-col rounded-xl border border-stone-200 bg-white p-6 text-left shadow-sm">
                <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-stone-900 text-white transition group-hover:rotate-[-6deg] group-hover:scale-110">
                  <PencilIcon />
                </span>
                <span className="text-lg font-semibold">Fill in the form</span>
                <span className="mt-1 text-sm text-stone-600">Type in what you learned on the call, a few short steps at a time.</span>
                <span className="mt-4 text-sm font-medium text-stone-900">Start typing <span className="inline-block transition group-hover:translate-x-1">→</span></span>
              </button>
              <button type="button" onClick={() => (startFresh(), go("notes", 0, "choose"))} className="lift group flex flex-col rounded-xl border border-stone-200 bg-white p-6 text-left shadow-sm">
                <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-violet-600 text-white transition group-hover:rotate-6 group-hover:scale-110">
                  <SparkIcon />
                </span>
                <span className="text-lg font-semibold">Use my notes</span>
                <span className="mt-1 text-sm text-stone-600">Add a call transcript, a photo or PDF of notes, or a voice note, and the form fills itself in for you to check.</span>
                <span className="mt-4 text-sm font-medium text-stone-900">Add my notes <span className="inline-block transition group-hover:translate-x-1">→</span></span>
              </button>
            </div>

            <div className="mt-8 border-t border-stone-200 pt-4">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">Or try a sample</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="secondary" onClick={() => sample(COMPLETE_SAMPLE)}>
                  Complete intake
                </Button>
                <Button type="button" variant="secondary" onClick={() => sample(MISSING_INFO_SAMPLE)}>
                  Missing information
                </Button>
                <Button type="button" variant="secondary" onClick={() => sample(MATERIAL_SAMPLE_INTAKE, MATERIAL_SAMPLE_TEXT)}>
                  With supporting material
                </Button>
              </div>
            </div>
          </div>
        )}

        {screen === "notes" && (
          <div key="notes" className={anim}>
            <h1 className="text-2xl font-semibold tracking-tight">Use my notes</h1>
            <p className="mt-1 mb-5 text-sm text-stone-500">Add your notes, and the form fills itself in. You check everything on the next screen.</p>
            <TranscriptFill
              form={form}
              material={material}
              text={notes}
              setText={setNotes}
              reader={reader}
              onFill={(found) => {
                setForm((f) => ({ ...f, ...found }));
                setFromCall((c) => ({ ...c, ...found }));
              }}
            />
            <p className="mt-5 flex gap-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
              <span aria-hidden="true">ⓘ</span>
              <span>
                {notes.trim()
                  ? "When you click Continue, your notes are read and the form is filled in for you. You can check and change everything on the next screens."
                  : "Nothing added yet. You can add notes above, or continue and fill the form in yourself."}
              </span>
            </p>
            <div className="mt-4 flex items-center justify-between gap-3">
              <Button type="button" variant="ghost" onClick={() => go("choose")}>
                ← Back
              </Button>
              <div className="flex items-center gap-2">
                {reader.error && (
                  <Button type="button" variant="secondary" onClick={() => go("form", 0, "notes")}>
                    Continue without filling
                  </Button>
                )}
                <Button type="button" busy={reader.busy} onClick={continueFromNotes}>
                  {reader.busy ? "Reading your notes…" : "Continue to the form →"}
                </Button>
              </div>
            </div>
          </div>
        )}

        {screen === "form" && (
          <div>
            <div className="flex items-start justify-between gap-3">
              <h1 className="text-2xl font-semibold tracking-tight">New proposal</h1>
              <button type="button" onClick={startOver} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-sm font-medium text-stone-700 shadow-sm hover:bg-stone-50">
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /></svg>
                Clear and start over
              </button>
            </div>
            <p className="mt-1 mb-5 text-sm text-stone-500">
              Anything you leave blank is marked as a gap in the draft, not guessed. Fields marked <span className="text-red-700">*</span> are required.
            </p>
            {filledNote && step === 0 && (
              <p className="anim-fade-up mb-4 flex gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
                <span aria-hidden="true">✓</span>
                <span>{filledNote}</span>
              </p>
            )}
            <Stepper step={step} onGo={(i) => go("form", i)} lacking={step === 2 ? [0, 1].filter((i) => needed.some((k) => stepOf(k) === i)) : []} />

            <div key={`form-${step}`} className={`mt-5 ${anim}`}>
              {step === 0 && (
                <Card title="Client and call">
                  <div className="grid gap-4 sm:grid-cols-2">{fields(["client_name", "client_email", "company_name", "date_of_call", "salesperson_name"])}</div>
                </Card>
              )}
              {step === 1 && (
                <Card title="What they need">
                  <div className="space-y-4">{fields(["client_needs_summary", "project_scope", "goals_and_objectives", "recommended_services", "proposed_timeline", "estimated_pricing"])}</div>
                </Card>
              )}
              {step === 2 && (
                <div className="space-y-5">
                  <Card title="Supporting material (optional)">
                    <p className="mb-5 text-sm text-stone-500">
                      Call notes, an old proposal, internal context. Claude uses the relevant parts and tells you what it used. Text only, up to {MAX_MATERIAL_CHARS.toLocaleString()} characters.
                    </p>
                    <div className="mb-5 grid gap-4 sm:grid-cols-3">
                      <ScanFile
                        onText={(name, text) => {
                          const merged = mergeFiles(material, [{ name, text }]);
                          // Added to whatever is there now, in case something was typed while it was reading.
                          setMaterial((m) => mergeFiles(m, [{ name, text }]).material);
                          return merged.added ? `Added the text from "${name}" below.` : `"${name}" is already in the box.`;
                        }}
                      />
                      <VoiceNote onText={(said) => setMaterial((m) => (m.trim() ? `${m.trimEnd()}\n${said}` : said))} />
                      <TextFiles
                        onFiles={(files) => {
                          const merged = mergeFiles(material, files);
                          setMaterial(merged.material);
                          return `Added ${merged.added} file(s).${merged.duplicates.length ? ` Skipped ${merged.duplicates.join(", ")}: already added.` : ""}`;
                        }}
                      />
                    </div>
                    <textarea rows={7} value={material} onChange={(e) => setMaterial(e.target.value)} className={inputCls} placeholder="Paste notes here…" />
                    <div className="mt-2 flex justify-end text-xs text-stone-500">
                      <span className={material.length > MAX_MATERIAL_CHARS ? "font-semibold text-red-700" : ""}>
                        {material.length.toLocaleString()} / {MAX_MATERIAL_CHARS.toLocaleString()}
                      </span>
                    </div>
                    {fieldErr("supporting_material") && <p className="mt-1 text-xs font-medium text-red-700">{fieldErr("supporting_material")}</p>}
                  </Card>

                  <Card title="Ready to generate?">
                    {needed.length > 0 ? (
                      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900">
                        <p className="font-semibold">Claude can&apos;t write a solid draft yet. Add these first:</p>
                        <ul className="mt-2 space-y-1.5">
                          {needed.map((k) => (
                            <li key={k}>
                              <button type="button" onClick={() => go("form", stepOf(k))} className="group flex items-center gap-2 text-left underline decoration-red-300 underline-offset-2 hover:decoration-red-700">
                                {FIELD_LABELS[k]}
                                <span aria-hidden="true" className="no-underline transition group-hover:translate-x-1">→</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                        <p className="mt-3 text-xs text-red-800">Every draft uses an AI call, so it only starts once these are in.</p>
                      </div>
                    ) : (
                      <p className="anim-pop-in text-sm font-medium text-emerald-700">✓ Everything the draft is written from is in.</p>
                    )}
                    {needed.length === 0 && missingRecommended.length > 0 && (
                      <div className="mt-4 rounded-lg bg-amber-50 p-4 text-xs text-amber-900">
                        <p className="font-semibold">Not provided yet: these will be marked as gaps to fill in later</p>
                        <ul className="mt-1 list-disc pl-4">
                          {missingRecommended.map((k) => (
                            <li key={k}>{FIELD_LABELS[k]}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <p className="mt-4 text-xs text-stone-500">Nothing is sent to the client. You&apos;ll review and edit the draft, then a second person approves it.</p>
                  </Card>
                </div>
              )}
            </div>

            {error && (
              <div className="mt-4">
                <ErrorBox error={error} title="Couldn't generate" />
              </div>
            )}

            <div className="mt-6 flex items-center justify-between gap-3">
              <Button type="button" variant="ghost" onClick={() => (step === 0 ? go(via) : go("form", step - 1))}>
                ← Back
              </Button>
              {step < 2 ? (
                <Button key="next" type="button" onClick={() => go("form", step + 1)}>
                  Next →
                </Button>
              ) : (
                <Button key="generate" type="button" onClick={generate} busy={busy} disabled={needed.length > 0} className="px-5 py-2.5">
                  {busy ? "Claude is drafting… (up to a minute)" : "Generate draft proposal"}
                </Button>
              )}
            </div>
            <div className="mt-4 text-center">
              <button type="button" onClick={clear} className="text-xs text-stone-500 underline hover:text-stone-800">
                Clear the form and start again
              </button>
            </div>
          </div>
        )}
      </form>
    </AppShell>
  );
}

const STEPS = ["Client and call", "What they need", "Extra material"];

/** Where you are in the form: three steps with a bar that fills as you go. Each step can be clicked. */
function Stepper({ step, onGo, lacking }: { step: number; onGo: (i: number) => void; lacking: number[] }) {
  return (
    <nav aria-label="Progress">
      <div className="h-1 overflow-hidden rounded-full bg-stone-200" aria-hidden="true">
        <div className="h-full rounded-full bg-stone-900 transition-[width] duration-500 ease-out" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
      </div>
      <ol className="mt-3 grid grid-cols-3 gap-2">
        {STEPS.map((label, i) => (
          <li key={label}>
            <button type="button" onClick={() => onGo(i)} aria-current={i === step ? "step" : undefined} className="no-press flex w-full items-center gap-2 text-left">
              <span
                key={i < step ? "done" : "todo"}
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold transition-colors duration-300 ${
                  lacking.includes(i) ? "anim-pop-in bg-red-600 text-white" : i < step ? "anim-pop-in bg-emerald-600 text-white" : i === step ? "bg-stone-900 text-white" : "bg-stone-200 text-stone-600"
                }`}
              >
                {i < step && !lacking.includes(i) ? "✓" : lacking.includes(i) ? "!" : i + 1}
              </span>
              <span className={`hidden text-sm sm:block ${i === step ? "font-semibold text-stone-900" : "text-stone-500"}`}>{label}</span>
            </button>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-sm font-semibold sm:hidden">{STEPS[step]}</p>
    </nav>
  );
}

const Icon = ({ children }: { children: ReactNode }) => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);
const PencilIcon = () => (
  <Icon>
    <path d="M4 20h4L19 9a2.1 2.1 0 0 0-4-4L4 16v4zM13.5 6.5l4 4" />
  </Icon>
);
const SparkIcon = () => (
  <Icon>
    <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3zM19 16l.7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7L19 16z" />
  </Icon>
);

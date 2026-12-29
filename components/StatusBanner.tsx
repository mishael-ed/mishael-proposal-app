"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { useUser } from "./useUser";

interface Status {
  ai: "claude" | "test_mode" | "not_configured";
  model: string;
  storage: string;
  email: "email" | "export";
  email_redirect: string | null;
  environment: string;
  public_url: string | null;
  failure_drills: boolean;
}

/** Tells staff up front what this deployment can and can't do, instead of failing mid-task. */
export function StatusBanner() {
  const [s, setS] = useState<Status | null>(null);
  const isManager = useUser()?.role === "manager";
  useEffect(() => {
    api<Status>("/api/status").then((r) => r.ok && setS(r.data));
  }, []);
  if (!s) return null;
  const notes: { tone: string; text: string }[] = [];
  if (s.ai === "test_mode") notes.push({ tone: "bg-fuchsia-100 text-fuchsia-900", text: "TEST MODE: AI text is canned, not written by Claude." });
  if (s.ai === "not_configured") notes.push({ tone: "bg-red-100 text-red-900", text: "AI generation is not configured (no API key). Generating will fail." });
  if (s.storage === "file") notes.push({ tone: "bg-stone-200 text-stone-800", text: "Local storage (.data/store.json). Development only." });
  if (s.storage === "not_configured") notes.push({ tone: "bg-red-100 text-red-900", text: "The proposal log (database) is not configured." });
  if (s.email === "export") notes.push({ tone: "bg-amber-100 text-amber-900", text: "Email sending is off. Approved proposals are published and the email is prepared for you to send." });
  if (!s.public_url) notes.push({ tone: "bg-red-100 text-red-900", text: "Sending is blocked: the public address for client links isn't set (PUBLIC_BASE_URL)." });
  if (s.environment === "preview") notes.push({ tone: "bg-sky-100 text-sky-900", text: "PREVIEW COPY: not the live app." });
  if (s.failure_drills) notes.push({ tone: "bg-sky-100 text-sky-900", text: "Failure drills are ON (demo mode)." });
  const redirect = s.email === "email" ? s.email_redirect : null;
  if (!notes.length && !redirect) return null;
  return (
    <div className="flex flex-wrap justify-center gap-1.5 border-b border-stone-200 bg-white px-4 py-1.5 text-center text-[11px] sm:gap-2 sm:px-6 sm:py-2 sm:text-xs">
      {redirect && <RedirectNote to={redirect} canEdit={isManager} onSaved={(to) => setS({ ...s, email_redirect: to })} />}
      {notes.map((n) => (
        <span key={n.text} className={`rounded px-2 py-1 font-medium ${n.tone}`}>
          {n.text}
        </span>
      ))}
    </div>
  );
}

/** The amber test-setup notice. A manager can change the address right here. */
function RedirectNote({ to, canEdit, onSaved }: { to: string; canEdit: boolean; onSaved: (to: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const r = await api<{ email_redirect: string }>("/api/settings/email-redirect", { method: "PUT", body: { to: draft } });
    setSaving(false);
    if (!r.ok) return setError(r.error.message);
    setError(null);
    setDraft(null);
    onSaved(r.data.email_redirect);
  }

  const button = "rounded border border-amber-300 bg-white px-2 py-0.5 font-medium hover:bg-amber-50 disabled:opacity-50";
  return (
    <div className="flex flex-wrap items-center justify-center gap-2 rounded bg-amber-100 px-2 py-1 font-medium text-amber-900">
      {draft === null ? (
        <>
          <span>Test setup: every client email goes to {to}, not to the client.</span>
          {canEdit && (
            <button type="button" className={button} onClick={() => setDraft(to)}>
              Change
            </button>
          )}
        </>
      ) : (
        <form onSubmit={save} className="flex flex-wrap items-center gap-2">
          <label htmlFor="redirect-to">Test setup: send every client email to</label>
          <input
            id="redirect-to"
            type="email"
            required
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            className="w-64 rounded border border-amber-300 bg-white px-2 py-0.5 text-stone-900"
          />
          <button type="submit" className={button} disabled={saving}>
            {saving ? "Saving..." : "Save"}
          </button>
          <button type="button" className={button} onClick={() => (setDraft(null), setError(null))}>
            Cancel
          </button>
          {error && <span className="text-red-700">{error}</span>}
        </form>
      )}
    </div>
  );
}

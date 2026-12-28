"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";

interface Status {
  ai: "claude" | "test_mode" | "not_configured";
  model: string;
  storage: string;
  email: "email" | "export";
  email_redirect: string | null;
  failure_drills: boolean;
}

/** Tells staff up front what this deployment can and can't do, instead of failing mid-task. */
export function StatusBanner() {
  const [s, setS] = useState<Status | null>(null);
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
  if (s.email === "email" && s.email_redirect) notes.push({ tone: "bg-amber-100 text-amber-900", text: `Test setup: every client email goes to ${s.email_redirect}, not to the client.` });
  if (s.failure_drills) notes.push({ tone: "bg-sky-100 text-sky-900", text: "Failure drills are ON (demo mode)." });
  if (!notes.length) return null;
  return (
    <div className="flex flex-wrap gap-2 border-b border-stone-200 bg-white px-6 py-2 text-xs">
      {notes.map((n) => (
        <span key={n.text} className={`rounded px-2 py-1 font-medium ${n.tone}`}>
          {n.text}
        </span>
      ))}
    </div>
  );
}

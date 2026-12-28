"use client";
import { useState, type FormEvent } from "react";
import { api, type ApiError } from "@/lib/client";
import { Button, ErrorBox, inputCls } from "@/components/ui";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const r = await api("/api/login", { method: "POST", body: { email, password } });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    const next = new URLSearchParams(window.location.search).get("next");
    window.location.href = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  };

  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-lg border border-stone-200 bg-white p-6 shadow-sm">
        <div>
          <h1 className="text-lg font-semibold">Koya Talent · Proposals</h1>
          <p className="text-sm text-stone-500">Internal tool. Sign in with your work account.</p>
          <p className="mt-1 text-xs text-stone-500">Salespeople write proposals. A manager approves them before anything reaches a client.</p>
        </div>
        <input type="email" autoFocus required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} placeholder="Email" aria-label="Email" />
        <input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} placeholder="Password" aria-label="Password" />
        {error && <ErrorBox error={error} title="Couldn't sign in" />}
        <Button type="submit" busy={busy} className="w-full">
          Sign in
        </Button>
      </form>
    </main>
  );
}

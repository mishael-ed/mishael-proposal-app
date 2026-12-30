"use client";
import { useState, type MouseEvent, type ReactNode } from "react";
import { startActivity } from "@/lib/activity";
import { FloatingProgress } from "./Progress";

/**
 * A download that shows it is being prepared. It stays an ordinary link, so opening it in a new
 * tab still works, and so does downloading with scripts off.
 */
export function DownloadLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const download = async (e: MouseEvent) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const done = startActivity();
    try {
      const res = await fetch(href, { cache: "no-store" });
      // An error or a sign-in page: let the browser show it.
      if (!res.ok || res.redirected) return window.location.assign(href);
      const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "proposal";
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      setProblem("The download didn't finish. Check your connection and try again.");
    } finally {
      done();
      setBusy(false);
    }
  };
  return (
    <>
      <a href={href} onClick={download} className={className} aria-busy={busy}>
        {children}
      </a>
      {busy && <FloatingProgress label="Preparing your download…" usual={3} />}
      {problem && <span role="alert" className="basis-full text-xs font-medium text-red-700">{problem}</span>}
    </>
  );
}

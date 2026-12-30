"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { isActive, subscribeActivity } from "@/lib/activity";
import { progressAt } from "@/lib/progress";

/** The thin bar across the top of every page while anything is being loaded or saved. */
export function TopBar() {
  const active = useSyncExternalStore(subscribeActivity, isActive, () => false);
  if (!active) return null;
  return (
    <div className="topbar fixed inset-x-0 top-0 z-[100] h-[3px] overflow-hidden bg-stone-200" aria-hidden="true">
      <div className="topbar-run h-full w-1/3 rounded-full bg-gradient-to-r from-violet-500 to-sky-400" />
    </div>
  );
}

/**
 * A labelled bar with a timer for a job that takes a while. `usual` is roughly how many seconds
 * it takes; it only sets the pace of the bar.
 */
export function Progress({ label, hint, usual = 8, since, className = "" }: { label: string; hint?: string; usual?: number; since?: string; className?: string }) {
  const [start] = useState(() => (since ? Date.parse(since) : Date.now()));
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  const seconds = Math.max(0, (now - start) / 1000);
  const slow = seconds > usual * 2.5;
  return (
    <div className={`anim-fade-in text-left ${className}`}>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span role="status" className="font-medium text-stone-900">
          {label}
        </span>
        <span className="shrink-0 text-xs tabular-nums text-stone-500">{Math.floor(seconds)} s</span>
      </div>
      <div role="progressbar" aria-label={label} className="mt-1.5 h-2 overflow-hidden rounded-full bg-stone-200">
        <div className="progress-fill h-full rounded-full bg-gradient-to-r from-violet-500 to-sky-400 transition-[width] duration-300 ease-out" style={{ width: `${Math.max(4, progressAt(seconds, usual))}%` }} />
      </div>
      {(slow || hint) && <p className="mt-1.5 text-xs text-stone-500">{slow ? "Taking longer than usual, but still working. Keep this page open." : hint}</p>}
    </div>
  );
}

/** The same, pinned to the bottom of the screen, so it is seen wherever the page is scrolled to. */
export function FloatingProgress(props: { label: string; hint?: string; usual?: number }) {
  // Put on the body: inside an animated page, "fixed" would mean the bottom of the page, not of the screen.
  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4">
      <div className="anim-menu-pop w-full max-w-md rounded-xl border border-stone-200 bg-white p-4 shadow-xl">
        <Progress {...props} />
      </div>
    </div>,
    document.body,
  );
}

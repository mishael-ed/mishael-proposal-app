"use client";
import { useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import type { ApiError } from "@/lib/client";

export function Button({
  variant = "primary",
  busy,
  children,
  className = "",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger" | "ghost"; busy?: boolean }) {
  const styles = {
    primary: "bg-stone-900 text-white hover:bg-stone-700 hover:shadow-md disabled:bg-stone-400",
    secondary: "bg-white text-stone-900 border border-stone-300 hover:bg-stone-100 disabled:text-stone-400",
    danger: "bg-red-700 text-white hover:bg-red-600 disabled:bg-red-300",
    ghost: "text-stone-700 hover:bg-stone-200 disabled:text-stone-400",
  }[variant];
  return (
    <button
      {...rest}
      disabled={rest.disabled || busy}
      className={`inline-flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition sm:py-1.5 disabled:cursor-not-allowed ${styles} ${className}`}
    >
      {busy && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />}
      {children}
    </button>
  );
}

/** Plain-language error with the technical trail (step, run id, cause) one click away. */
export function ErrorBox({ error, title, onDismiss }: { error: ApiError; title?: string; onDismiss?: () => void }) {
  const [open, setOpen] = useState(false);
  const hasDetail = error.step || error.run_id || error.detail || error.code;
  return (
    <div role="alert" className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-900">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold">{title ?? "That didn't work"}</p>
          <p className="mt-0.5">{error.message}</p>
          {error.fields && Object.keys(error.fields).length > 0 && (
            <ul className="mt-1 list-disc pl-5">
              {Object.entries(error.fields).map(([k, v]) => (
                <li key={k}>{v}</li>
              ))}
            </ul>
          )}
        </div>
        {onDismiss && (
          <button onClick={onDismiss} className="text-red-700 hover:text-red-900" aria-label="Dismiss">
            ✕
          </button>
        )}
      </div>
      {hasDetail && (
        <button onClick={() => setOpen(!open)} className="mt-2 text-xs underline">
          {open ? "Hide" : "Show"} technical details
        </button>
      )}
      {open && (
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 rounded bg-white/70 p-2 font-mono text-xs">
          <dt>code</dt>
          <dd>{error.code}</dd>
          {error.step && (
            <>
              <dt>failed step</dt>
              <dd>{error.step}</dd>
            </>
          )}
          {error.run_id && (
            <>
              <dt>run id</dt>
              <dd className="break-all">{error.run_id}</dd>
            </>
          )}
          {error.detail && (
            <>
              <dt>cause</dt>
              <dd className="break-all whitespace-pre-wrap">{error.detail}</dd>
            </>
          )}
        </dl>
      )}
    </div>
  );
}

export function Card({ title, children, actions, className = "" }: { title?: ReactNode; children: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <section className={`rounded-lg border border-stone-200 bg-white p-4 shadow-sm ${className}`}>
      {(title || actions) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title && <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-600">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function Field({
  label,
  hint,
  error,
  required,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-stone-800">
        {label}{required && <span className="text-red-700" aria-hidden="true"> *</span>}
      </span>
      {hint && <span className="block text-xs text-stone-500">{hint}</span>}
      <div className="mt-1">{children}</div>
      {error && <span className="mt-1 block text-xs font-medium text-red-700">{error}</span>}
    </label>
  );
}

export const inputCls =
  "w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-base shadow-sm placeholder:text-stone-400 focus:border-stone-500 focus:outline-none focus:ring-2 focus:ring-stone-200 sm:text-sm";

/** The look of the "add notes" buttons: an icon, a title and one line, with room around them. */
export const tileCls =
  "group flex w-full cursor-pointer items-center gap-3.5 rounded-xl border border-stone-200 bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-stone-400 hover:shadow-md";

export function TileIcon({ children, tone = "bg-stone-100 text-stone-700" }: { children: ReactNode; tone?: string }) {
  return <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg transition group-hover:scale-105 ${tone}`}>{children}</span>;
}

export function TileText({ title, hint }: { title: string; hint: string }) {
  return (
    <span className="min-w-0">
      <span className="block text-sm font-semibold text-stone-900">{title}</span>
      <span className="mt-0.5 block text-xs leading-snug text-stone-500">{hint}</span>
    </span>
  );
}

export const tileIcon = (d: string) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

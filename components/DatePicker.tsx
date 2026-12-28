"use client";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { todayInLagos } from "@/lib/intake";
import { formatCallDate } from "@/lib/sections";
import { inputCls } from "./ui";

// Replaces <input type="date">, whose popup is drawn by the browser and can't be styled.
// The value stays "YYYY-MM-DD" (or ""), the same as the native input.

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const pad = (n: number) => String(n).padStart(2, "0");
const toIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromIso = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
/** Same day in another month, clamped so 31 January + 1 month is the end of February. */
const addMonths = (d: Date, n: number) => {
  const last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate();
  return new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), last));
};

export function DatePicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(() => new Date());
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const grid = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  // Keep keyboard focus on the highlighted day while moving around the grid.
  useEffect(() => {
    if (open && grid.current?.contains(document.activeElement)) {
      grid.current.querySelector<HTMLButtonElement>('[tabindex="0"]')?.focus();
    }
  }, [open, cursor]);

  const toggle = () => {
    if (!open) setCursor(value ? fromIso(value) : new Date());
    setOpen(!open);
  };
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  const pick = (iso: string) => {
    onChange(iso);
    close();
  };

  const onGridKey = (e: KeyboardEvent) => {
    const days = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (days) setCursor(addDays(cursor, days));
    else if (e.key === "PageUp" || e.key === "PageDown") setCursor(addMonths(cursor, e.key === "PageUp" ? -1 : 1));
    else return;
    e.preventDefault();
  };

  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const start = addDays(first, -((first.getDay() + 6) % 7)); // weeks start on Monday
  const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const today = toIso(new Date());
  const latest = todayInLagos(); // a discovery call can't be in the future
  const arrowCls = "flex h-8 w-8 items-center justify-center rounded-md text-stone-600 hover:bg-stone-100";

  return (
    <div ref={root} className="relative" onKeyDown={(e) => e.key === "Escape" && open && close()}>
      <button
        ref={trigger}
        type="button"
        onClick={toggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={`${inputCls} flex items-center justify-between gap-2 text-left`}
      >
        <span className={value ? "" : "text-stone-400"}>{formatCallDate(value) ?? "Pick a date"}</span>
        <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-stone-500" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
          <path d="M3.5 10h17M8 3v4M16 3v4" />
        </svg>
      </button>

      {open && (
        // preventDefault: inside a <label>, a click on blank space would otherwise re-click the trigger.
        <div role="dialog" aria-label="Choose a date" onClick={(e) => e.preventDefault()} className="absolute left-0 z-20 mt-1 w-72 rounded-lg border border-stone-200 bg-white p-3 shadow-lg">
          <div className="mb-2 flex items-center justify-between">
            <button type="button" className={arrowCls} aria-label="Previous month" onClick={() => setCursor(addMonths(cursor, -1))}>
              ‹
            </button>
            <span aria-live="polite" className="text-sm font-semibold text-stone-800">
              {cursor.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}
            </span>
            <button type="button" className={arrowCls} aria-label="Next month" onClick={() => setCursor(addMonths(cursor, 1))}>
              ›
            </button>
          </div>

          <div className="grid grid-cols-7 text-center text-xs font-medium text-stone-400">
            {WEEKDAYS.map((d) => (
              <span key={d} className="py-1">
                {d}
              </span>
            ))}
          </div>
          <div ref={grid} onKeyDown={onGridKey} className="grid grid-cols-7 gap-y-0.5">
            {cells.map((d) => {
              const iso = toIso(d);
              const tone =
                iso === value
                  ? "bg-stone-900 font-semibold text-white"
                  : `hover:bg-stone-100 ${d.getMonth() === cursor.getMonth() ? "text-stone-800" : "text-stone-300"} ${iso === today ? "font-semibold ring-1 ring-stone-400 ring-inset" : ""}`;
              return (
                <button
                  key={iso}
                  type="button"
                  tabIndex={iso === toIso(cursor) ? 0 : -1}
                  aria-label={formatCallDate(iso) ?? iso}
                  aria-pressed={iso === value}
                  onClick={() => pick(iso)}
                  disabled={iso > latest}
                  className={`mx-auto h-8 w-8 rounded-md text-sm disabled:cursor-not-allowed disabled:opacity-30 ${tone}`}
                >
                  {d.getDate()}
                </button>
              );
            })}
          </div>

          <div className="mt-2 flex justify-between border-t border-stone-100 pt-2 text-xs font-medium">
            <button type="button" onClick={() => pick("")} className="rounded px-2 py-1 text-stone-500 hover:bg-stone-100">
              Clear
            </button>
            <button type="button" onClick={() => pick(today)} className="rounded px-2 py-1 text-stone-900 hover:bg-stone-100">
              Today
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

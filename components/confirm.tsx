"use client";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Red, for things that can't be taken back. The safe button is focused first. */
  danger?: boolean;
}

/**
 * Asks a question in a card in the middle of the screen and resolves true or false.
 * Works from anywhere in client code, so it replaces the browser's plain confirm box.
 */
export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const finish = (answer: boolean) => {
      root.unmount();
      host.remove();
      resolve(answer);
    };
    root.render(<Dialog {...options} onAnswer={finish} />);
  });
}

function Dialog({ title, message, confirmLabel = "Continue", cancelLabel = "Cancel", danger, onAnswer }: ConfirmOptions & { onAnswer: (yes: boolean) => void }) {
  const [closing, setClosing] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const ok = useRef<HTMLButtonElement>(null);
  const before = useRef<HTMLElement | null>(null);

  const answer = (yes: boolean) => {
    setClosing(true);
    setTimeout(() => onAnswer(yes), 140);
  };

  useEffect(() => {
    before.current = document.activeElement as HTMLElement | null;
    const scroll = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    (danger ? cancel : ok).current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return answer(false);
      if (e.key !== "Tab") return;
      // Keep the keyboard inside the card.
      const first = cancel.current!;
      const last = ok.current!;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = scroll;
      before.current?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <button type="button" tabIndex={-1} aria-label={cancelLabel} onClick={() => answer(false)} className={`no-press absolute inset-0 cursor-default bg-stone-900/50 backdrop-blur-[3px] ${closing ? "anim-fade-out" : "anim-fade-in"}`} />
      <div role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-message" className={`relative w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-2xl ${closing ? "anim-dialog-out" : "anim-dialog-in"}`}>
        <div className="flex gap-4">
          <span className={`anim-pop-in flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${danger ? "bg-red-100 text-red-700" : "bg-stone-100 text-stone-800"}`}>
            {danger ? (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M9 7V4h6v3" />
              </svg>
            ) : (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 8h.01M11 12h1v5h1" />
              </svg>
            )}
          </span>
          <div className="min-w-0">
            <h2 id="confirm-title" className="text-lg font-semibold tracking-tight text-stone-900">
              {title}
            </h2>
            <p id="confirm-message" className="mt-1 text-sm leading-relaxed text-stone-600">
              {message}
            </p>
          </div>
        </div>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button ref={cancel} type="button" onClick={() => answer(false)} className="rounded-md border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-900 hover:bg-stone-100">
            {cancelLabel}
          </button>
          <button ref={ok} type="button" onClick={() => answer(true)} className={`rounded-md px-4 py-2 text-sm font-medium text-white ${danger ? "bg-red-700 hover:bg-red-600" : "bg-stone-900 hover:bg-stone-700"}`}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

"use client";
import { startActivity } from "./activity";
import type { ApiErrorBody, ProposalStatus } from "./types";

export type ApiError = ApiErrorBody["error"];
export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiError; status: number };

/** fetch wrapper: always resolves, and always gives a readable error with code/step/run id. `quiet` is for background checks. */
export async function api<T>(url: string, init?: { method?: string; body?: unknown; quiet?: boolean }): Promise<ApiResult<T>> {
  const done = init?.quiet ? null : startActivity();
  try {
    return await request<T>(url, init);
  } finally {
    done?.();
  }
}

async function request<T>(url: string, init?: { method?: string; body?: unknown }): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: init?.method ?? "GET",
      headers: init?.body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
    });
  } catch (e) {
    return { ok: false, status: 0, error: { code: "network", message: "Couldn't reach the server. Check your connection.", detail: String(e) } };
  }
  const reading = (init?.method ?? "GET") === "GET";
  if (res.status === 401 && !reading && url !== "/api/login") {
    // Leaving the page would lose what was typed, so say how to carry on instead.
    return { ok: false, status: 401, error: { code: "session_ended", message: "Your session ended, so nothing was saved. Sign in again in another tab, come back and press the button again. What you typed is still here." } };
  }
  if (res.status === 401 && typeof window !== "undefined" && window.location.pathname !== "/login") {
    // Session expired: a full reload to the sign-in page also drops any stale client state.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
  }
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    return { ok: false, status: res.status, error: { code: "bad_response", message: `The server returned an unreadable response (HTTP ${res.status}).` } };
  }
  if (!res.ok) {
    const err = (json as ApiErrorBody)?.error ?? { code: "unknown", message: `Request failed (HTTP ${res.status}).` };
    return { ok: false, status: res.status, error: err };
  }
  return { ok: true, data: json as T };
}

export const STATUS_LABEL: Record<ProposalStatus, { label: string; tone: string; explain: string }> = {
  generating: { label: "Generating", tone: "bg-sky-100 text-sky-800", explain: "Claude is drafting the proposal." },
  generation_failed: { label: "Generation failed", tone: "bg-red-100 text-red-800", explain: "The draft couldn't be created. See the error and retry." },
  draft: { label: "Draft", tone: "bg-stone-200 text-stone-800", explain: "Being reviewed and edited by the salesperson." },
  changes_requested: { label: "Changes requested", tone: "bg-amber-100 text-amber-900", explain: "The approver asked for changes before it can go out." },
  pending_approval: { label: "Awaiting approval", tone: "bg-violet-100 text-violet-800", explain: "Waiting for a second person to approve it." },
  approved: { label: "Approved", tone: "bg-emerald-100 text-emerald-800", explain: "Approved internally and ready to send to the client." },
  sending: { label: "Sending", tone: "bg-sky-100 text-sky-800", explain: "Being delivered to the client." },
  needs_checking: { label: "Needs checking", tone: "bg-orange-200 text-orange-900", explain: "It isn't known whether the client got the email. A manager decides." },
  sent: { label: "Sent", tone: "bg-emerald-600 text-white", explain: "Emailed to the client." },
  exported: { label: "Finalised", tone: "bg-emerald-600 text-white", explain: "Approved document published; send the prepared email yourself." },
};

export function fmtTime(iso: string) {
  return new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" });
}

import "server-only";
import { randomUUID } from "node:crypto";
import { isValidEmail } from "../intake";
import type { User } from "../types";
import { config } from "./config";
import { AppError } from "./errors";
import { getStore, type Store } from "./store";

const ACTION = "email_redirect";

/**
 * Where test emails go. EMAIL_REDIRECT_TO switches redirecting on; a manager can change the
 * address from the app. Each change is a log entry (who, when, what), and the newest one wins.
 * With the variable removed, saved addresses are ignored and clients are emailed.
 */
export async function emailRedirect(store: Store): Promise<string | null> {
  const fallback = config.emailRedirect();
  if (!fallback) return null;
  const saved = (await store.latestEvent(ACTION))?.detail?.to;
  return typeof saved === "string" ? saved : fallback;
}

export async function setEmailRedirect(value: unknown, user: User): Promise<string> {
  if (user.role !== "manager") throw new AppError("not_manager", "Only a manager can change where test emails go.", 403);
  if (!config.emailRedirect()) throw new AppError("redirect_off", "Test redirection is off: emails go to clients.", 409);
  const to = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (!isValidEmail(to)) throw new AppError("invalid_email", "Enter a valid email address.", 422);
  await getStore().addEvent({
    id: randomUUID(),
    proposal_id: null,
    run_id: randomUUID(),
    action: ACTION,
    step: null,
    status: "info",
    message: `Test emails now go to ${to}`,
    detail: { to, by: user.email },
    created_at: new Date().toISOString(),
  });
  return to;
}

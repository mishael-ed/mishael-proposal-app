import "server-only";
import { AppError, describe } from "./errors";
import { newId, sha256 } from "./hash";
import { getStore } from "./store";

const MAX_FAILURES = 10;
const WINDOW_MS = 15 * 60 * 1000;
// The address is hashed so the log doesn't collect what people type into the sign-in box.
const action = (email: string) => `login_failed:${sha256(email.trim().toLowerCase()).slice(0, 16)}`;

/**
 * Counted in the shared log, so it holds across server instances. If the log can't be read,
 * sign-in still works: a database outage shouldn't lock everyone out.
 */
export async function assertNotLockedOut(email: string) {
  let failures: number;
  try {
    failures = await getStore().countEventsSince(action(email), "info", new Date(Date.now() - WINDOW_MS).toISOString());
  } catch (e) {
    console.error("[login] could not count failures:", describe(e));
    return;
  }
  if (failures >= MAX_FAILURES) throw new AppError("locked_out", "Too many wrong passwords for this account. Wait 15 minutes and try again.", 429);
}

export async function recordFailure(email: string) {
  try {
    await getStore().addEvent({ id: newId(), proposal_id: null, run_id: newId(), action: action(email), step: null, status: "info", message: "Wrong password", detail: null, created_at: new Date().toISOString() });
  } catch (e) {
    console.error("[login] could not record a failure:", describe(e));
  }
}

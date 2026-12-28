import "server-only";
import { config } from "./config";

/** Secret used to sign session cookies. Falls back to a value derived from the passcode. */
export function sessionSecret(): string | null {
  const s = config.sessionSecret();
  if (s) return s;
  const p = config.appPasscode();
  return p ? `derived-session-secret:${p}` : null;
}

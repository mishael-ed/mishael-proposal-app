import "server-only";
import { publicUrlProblem } from "../public-url";
import { AppError } from "./errors";

/** All environment access in one place. Nothing here is ever sent to the browser. */
const env = (k: string) => {
  const v = process.env[k]?.trim();
  return v ? v : null;
};

export const isHosted = () => !!process.env.VERCEL;

export const config = {
  // Sonnet 5.6, not Opus: proposal prose is well within Sonnet's range at half the price,
  // and the personal key has a $75 cap for the whole programme. Override with CLAUDE_MODEL.
  model: () => env("CLAUDE_MODEL") ?? "claude-sonnet-5-6",
  aiFake: () => env("AI_FAKE") === "1",
  aiConfigured: () => !!(env("ANTHROPIC_API_KEY") || env("ANTHROPIC_AUTH_TOKEN")),
  // A typo here must not turn the cost guard off ("abc" is NaN, and nothing is ever >= NaN).
  maxAiCallsPerDay: () => {
    const n = Number(env("MAX_AI_CALLS_PER_DAY") ?? "80");
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 80;
  },

  supabaseUrl: () => env("SUPABASE_URL"),
  supabaseServiceKey: () => env("SUPABASE_SERVICE_ROLE_KEY"),

  resendKey: () => env("RESEND_API_KEY"),
  emailFrom: () => env("EMAIL_FROM") ?? "Koya Talent Proposals <onboarding@resend.dev>",

  /** Before real client use: every email goes to this address instead of the client. Remove to go live. */
  emailRedirect: () => env("EMAIL_REDIRECT_TO"),

  appUsers: () => env("APP_USERS"),
  sessionSecret: () => env("SESSION_SECRET"),

  /** Lets the demo force a failure at a named step. Off unless explicitly enabled. */
  failureDrills: () => env("FAILURE_DRILLS") === "on",

  publicBaseUrl: () => env("PUBLIC_BASE_URL"),
};

/**
 * The base of every link a client gets. Never taken from the request: a send started from a
 * laptop or a preview deployment would email that machine's address.
 */
export function publicBaseUrl(): string {
  const configured = config.publicBaseUrl();
  const problem = publicUrlProblem(configured);
  if (problem) {
    throw new AppError("no_public_url", `Sending is blocked: ${problem}. Nothing was sent and the proposal is still approved. An admin needs to fix the setting, then send again.`, 503, { step: "link" });
  }
  return new URL(configured!).origin;
}

import "server-only";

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
  maxAiCallsPerDay: () => Number(env("MAX_AI_CALLS_PER_DAY") ?? "80"),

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

/** Base URL for links that go to clients: env override, else the request's own origin. */
export function baseUrl(req: Request): string {
  const configured = config.publicBaseUrl();
  if (configured) return configured.replace(/\/+$/, "");
  return new URL(req.url).origin;
}

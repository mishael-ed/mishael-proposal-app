import { NextResponse } from "next/server";
import { config } from "@/lib/server/config";
import { emailMode } from "@/lib/server/email";
import { errorResponse } from "@/lib/server/errors";
import { emailRedirect } from "@/lib/server/redirect";
import { getStore } from "@/lib/server/store";
import { publicUrlProblem } from "@/lib/public-url";

/** What this deployment can do, so the UI can say so plainly instead of failing later. */
export async function GET() {
  try {
    let storage: string;
    let redirect = config.emailRedirect();
    try {
      storage = getStore().kind;
      redirect = await emailRedirect(getStore());
    } catch {
      storage = "not_configured";
    }
    return NextResponse.json({
      ai: config.aiFake() ? "test_mode" : config.aiConfigured() ? "claude" : "not_configured",
      model: config.model(),
      storage,
      email: emailMode(),
      environment: process.env.VERCEL_ENV ?? (process.env.VERCEL ? "production" : "local"),
      email_redirect: redirect,
      public_url: publicUrlProblem(config.publicBaseUrl()) ? null : new URL(config.publicBaseUrl()!).origin,
      failure_drills: config.failureDrills(),
    });
  } catch (e) {
    return errorResponse(e);
  }
}

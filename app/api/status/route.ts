import { NextResponse } from "next/server";
import { config } from "@/lib/server/config";
import { emailMode } from "@/lib/server/email";
import { errorResponse } from "@/lib/server/errors";
import { getStore } from "@/lib/server/store";

/** What this deployment can do, so the UI can say so plainly instead of failing later. */
export async function GET() {
  try {
    let storage: string;
    try {
      storage = getStore().kind;
    } catch {
      storage = "not_configured";
    }
    return NextResponse.json({
      ai: config.aiFake() ? "test_mode" : config.aiConfigured() ? "claude" : "not_configured",
      model: config.model(),
      storage,
      email: emailMode(),
      approvals: config.approverCode() ? "configured" : "not_configured",
      failure_drills: config.failureDrills(),
    });
  } catch (e) {
    return errorResponse(e);
  }
}

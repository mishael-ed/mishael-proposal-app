import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/server/errors";
import { rateLimit } from "@/lib/server/ratelimit";
import { getStore } from "@/lib/server/store";

/** Called once a day by Vercel, so a free database project doesn't pause for being idle. Shows nothing. */
export async function GET(req: Request) {
  try {
    rateLimit(req, "keepalive", 10);
    await getStore().listProposals(1);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}

import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { errorResponse } from "@/lib/server/errors";
import { readJson } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/ratelimit";
import { fillFromTranscript } from "@/lib/server/transcript";

export const maxDuration = 180;

export async function POST(req: Request) {
  try {
    const user = await requireUser(req);
    rateLimit(req, "transcript", 4);
    const body = await readJson(req);
    return NextResponse.json(await fillFromTranscript(body.text, user));
  } catch (e) {
    return errorResponse(e);
  }
}

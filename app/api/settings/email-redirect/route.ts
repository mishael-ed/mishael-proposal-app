import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { errorResponse } from "@/lib/server/errors";
import { readJson } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/ratelimit";
import { setEmailRedirect } from "@/lib/server/redirect";

export async function PUT(req: Request) {
  try {
    rateLimit(req, "settings", 6);
    const user = await requireUser(req);
    const body = await readJson(req);
    return NextResponse.json({ email_redirect: await setEmailRedirect(body.to, user) });
  } catch (e) {
    return errorResponse(e);
  }
}

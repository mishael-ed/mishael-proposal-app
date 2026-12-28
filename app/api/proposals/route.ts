import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { errorResponse } from "@/lib/server/errors";
import { readJson } from "@/lib/server/http";
import { createProposal, listProposals } from "@/lib/server/proposals";
import { rateLimit } from "@/lib/server/ratelimit";
import { readDrill } from "@/lib/server/runs";

export const maxDuration = 180;

export async function GET(req: Request) {
  try {
    const proposals = await listProposals(await requireUser(req));
    return NextResponse.json({ proposals });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser(req);
    rateLimit(req, "generate", 6);
    const body = await readJson(req);
    const result = await createProposal(body, user, readDrill(body.drill));
    return NextResponse.json(result, { status: result.existing ? 200 : 201 });
  } catch (e) {
    return errorResponse(e);
  }
}

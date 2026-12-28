import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/server/errors";
import { readJson } from "@/lib/server/http";
import { createProposal, listProposals } from "@/lib/server/proposals";
import { rateLimit } from "@/lib/server/ratelimit";
import { readDrill } from "@/lib/server/runs";

export const maxDuration = 180;

export async function GET() {
  try {
    const proposals = await listProposals();
    return NextResponse.json({ proposals });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: Request) {
  try {
    rateLimit(req, "generate", 6);
    const body = await readJson(req);
    const result = await createProposal(body, readDrill(body.drill));
    return NextResponse.json(result, { status: result.existing ? 200 : 201 });
  } catch (e) {
    return errorResponse(e);
  }
}

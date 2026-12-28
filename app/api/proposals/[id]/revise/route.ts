import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { errorResponse } from "@/lib/server/errors";
import { reviseProposal } from "@/lib/server/proposals";
import { rateLimit } from "@/lib/server/ratelimit";

export async function POST(req: Request, ctx: RouteContext<"/api/proposals/[id]/revise">) {
  try {
    rateLimit(req, "edit", 30);
    const user = await requireUser(req);
    const { id } = await ctx.params;
    return NextResponse.json(await reviseProposal(id, user));
  } catch (e) {
    return errorResponse(e);
  }
}

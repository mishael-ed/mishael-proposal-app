import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { errorResponse } from "@/lib/server/errors";
import { readJson } from "@/lib/server/http";
import { deleteProposal, getProposalWithEvents } from "@/lib/server/proposals";
import { rateLimit } from "@/lib/server/ratelimit";

export async function GET(req: Request, ctx: RouteContext<"/api/proposals/[id]">) {
  try {
    const { id } = await ctx.params;
    return NextResponse.json(await getProposalWithEvents(id, await requireUser(req)));
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: Request, ctx: RouteContext<"/api/proposals/[id]">) {
  try {
    rateLimit(req, "approval", 12);
    const user = await requireUser(req);
    const { id } = await ctx.params;
    return NextResponse.json(await deleteProposal(id, await readJson(req, 5_000), user));
  } catch (e) {
    return errorResponse(e);
  }
}

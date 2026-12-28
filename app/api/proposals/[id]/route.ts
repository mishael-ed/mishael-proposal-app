import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { errorResponse } from "@/lib/server/errors";
import { getProposalWithEvents } from "@/lib/server/proposals";

export async function GET(req: Request, ctx: RouteContext<"/api/proposals/[id]">) {
  try {
    const { id } = await ctx.params;
    return NextResponse.json(await getProposalWithEvents(id, await requireUser(req)));
  } catch (e) {
    return errorResponse(e);
  }
}

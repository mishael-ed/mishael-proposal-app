import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/server/errors";
import { getProposalWithEvents } from "@/lib/server/proposals";

export async function GET(_req: Request, ctx: RouteContext<"/api/proposals/[id]">) {
  try {
    const { id } = await ctx.params;
    return NextResponse.json(await getProposalWithEvents(id));
  } catch (e) {
    return errorResponse(e);
  }
}

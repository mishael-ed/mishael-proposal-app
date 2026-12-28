import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { errorResponse } from "@/lib/server/errors";
import { readJson } from "@/lib/server/http";
import { updateRecipient } from "@/lib/server/proposals";

export async function PATCH(req: Request, ctx: RouteContext<"/api/proposals/[id]/recipient">) {
  try {
    const { id } = await ctx.params;
    return NextResponse.json({ proposal: await updateRecipient(id, await readJson(req), await requireUser(req)) });
  } catch (e) {
    return errorResponse(e);
  }
}

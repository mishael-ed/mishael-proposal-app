import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { errorResponse } from "@/lib/server/errors";
import { readJson } from "@/lib/server/http";
import { answerQuestion } from "@/lib/server/proposals";
import { rateLimit } from "@/lib/server/ratelimit";

export async function POST(req: Request, ctx: RouteContext<"/api/proposals/[id]/questions">) {
  try {
    rateLimit(req, "edit", 30);
    const user = await requireUser(req);
    const { id } = await ctx.params;
    const body = await readJson(req, 10_000);
    return NextResponse.json({ proposal: await answerQuestion(id, body, user) });
  } catch (e) {
    return errorResponse(e);
  }
}

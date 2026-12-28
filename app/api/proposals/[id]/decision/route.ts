import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/server/errors";
import { readJson } from "@/lib/server/http";
import { decide } from "@/lib/server/proposals";
import { rateLimit } from "@/lib/server/ratelimit";
import { readDrill } from "@/lib/server/runs";

export async function POST(req: Request, ctx: RouteContext<"/api/proposals/[id]/decision">) {
  try {
    rateLimit(req, "approval", 6); // slows down guessing the approver code
    const { id } = await ctx.params;
    const body = await readJson(req);
    return NextResponse.json({ proposal: await decide(id, body, readDrill(body.drill)) });
  } catch (e) {
    return errorResponse(e);
  }
}

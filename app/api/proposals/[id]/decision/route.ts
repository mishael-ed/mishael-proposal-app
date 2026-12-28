import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { errorResponse } from "@/lib/server/errors";
import { readJson } from "@/lib/server/http";
import { decide } from "@/lib/server/proposals";
import { rateLimit } from "@/lib/server/ratelimit";
import { readDrill } from "@/lib/server/runs";

export async function POST(req: Request, ctx: RouteContext<"/api/proposals/[id]/decision">) {
  try {
    rateLimit(req, "approval", 6);
    const { id } = await ctx.params;
    const body = await readJson(req);
    return NextResponse.json({ proposal: await decide(id, body, await requireUser(req), readDrill(body.drill)) });
  } catch (e) {
    return errorResponse(e);
  }
}

import { NextResponse } from "next/server";
import { baseUrl } from "@/lib/server/config";
import { requireUser } from "@/lib/server/auth";
import { errorResponse } from "@/lib/server/errors";
import { readJson } from "@/lib/server/http";
import { send } from "@/lib/server/proposals";
import { rateLimit } from "@/lib/server/ratelimit";
import { readDrill } from "@/lib/server/runs";

export const maxDuration = 60;

export async function POST(req: Request, ctx: RouteContext<"/api/proposals/[id]/send">) {
  try {
    rateLimit(req, "send", 6);
    const { id } = await ctx.params;
    const body = await readJson(req);
    return NextResponse.json(await send(id, body, baseUrl(req), await requireUser(req), readDrill(body.drill)));
  } catch (e) {
    return errorResponse(e);
  }
}

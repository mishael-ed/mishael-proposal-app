import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { errorResponse } from "@/lib/server/errors";
import { readJson } from "@/lib/server/http";
import { addMaterial } from "@/lib/server/proposals";
import { rateLimit } from "@/lib/server/ratelimit";
import { readDrill } from "@/lib/server/runs";

export const maxDuration = 180;

export async function POST(req: Request, ctx: RouteContext<"/api/proposals/[id]/material">) {
  try {
    rateLimit(req, "regenerate", 10);
    const user = await requireUser(req);
    const { id } = await ctx.params;
    const body = await readJson(req);
    return NextResponse.json(await addMaterial(id, body, user, readDrill(body.drill)));
  } catch (e) {
    return errorResponse(e);
  }
}

import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/server/errors";
import { readJson } from "@/lib/server/http";
import { retryGeneration } from "@/lib/server/proposals";
import { rateLimit } from "@/lib/server/ratelimit";
import { readDrill } from "@/lib/server/runs";

export const maxDuration = 180;

export async function POST(req: Request, ctx: RouteContext<"/api/proposals/[id]/generate">) {
  try {
    rateLimit(req, "generate", 6);
    const { id } = await ctx.params;
    const body = await readJson(req);
    return NextResponse.json({ proposal: await retryGeneration(id, body.expected_version, readDrill(body.drill)) });
  } catch (e) {
    return errorResponse(e);
  }
}

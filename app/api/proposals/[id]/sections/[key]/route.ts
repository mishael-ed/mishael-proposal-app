import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { AppError, errorResponse } from "@/lib/server/errors";
import { readJson } from "@/lib/server/http";
import { acknowledgeWarnings, editSection, regenerate } from "@/lib/server/proposals";
import { rateLimit } from "@/lib/server/ratelimit";
import { readDrill } from "@/lib/server/runs";
import { isSectionKey } from "@/lib/sections";

export const maxDuration = 180;

async function params(ctx: RouteContext<"/api/proposals/[id]/sections/[key]">) {
  const { id, key } = await ctx.params;
  if (!isSectionKey(key)) throw new AppError("not_found", "That section doesn't exist.", 404);
  return { id, key };
}

/** Manual edit of one section. */
export async function PATCH(req: Request, ctx: RouteContext<"/api/proposals/[id]/sections/[key]">) {
  try {
    const { id, key } = await params(ctx);
    return NextResponse.json({ proposal: await editSection(id, key, await readJson(req), await requireUser(req)) });
  } catch (e) {
    return errorResponse(e);
  }
}

/** action=regenerate (AI rewrites only this section) or action=acknowledge (figures checked). */
export async function POST(req: Request, ctx: RouteContext<"/api/proposals/[id]/sections/[key]">) {
  try {
    const { id, key } = await params(ctx);
    const user = await requireUser(req);
    const body = await readJson(req);
    if (body.action === "acknowledge") return NextResponse.json({ proposal: await acknowledgeWarnings(id, key, body, user) });
    if (body.action === "regenerate") {
      rateLimit(req, "regenerate", 10);
      return NextResponse.json({ proposal: await regenerate(id, key, body, user, readDrill(body.drill)) });
    }
    throw new AppError("bad_action", "Unknown section action.", 400);
  } catch (e) {
    return errorResponse(e);
  }
}

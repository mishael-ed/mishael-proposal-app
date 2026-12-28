import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { errorResponse } from "@/lib/server/errors";

export async function GET(req: Request) {
  try {
    return NextResponse.json({ user: await requireUser(req) });
  } catch (e) {
    return errorResponse(e);
  }
}

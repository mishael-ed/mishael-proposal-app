import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { AppError, errorResponse } from "@/lib/server/errors";
import { readScan } from "@/lib/server/ocr";
import { rateLimit } from "@/lib/server/ratelimit";

export const maxDuration = 180;

export async function POST(req: Request) {
  try {
    const user = await requireUser(req);
    rateLimit(req, "ocr", 6);
    const form = await req.formData().catch(() => {
      throw new AppError("bad_file", "The upload didn't arrive properly. Try again with a file under 4 MB.", 400);
    });
    return NextResponse.json(await readScan(form.get("file"), user));
  } catch (e) {
    return errorResponse(e);
  }
}

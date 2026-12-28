import "server-only";
import { AppError } from "./errors";

/** Parse a JSON body, rejecting non-objects and oversized payloads with a clear message. */
export async function readJson(req: Request, maxBytes = 200_000): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (text.length > maxBytes) throw new AppError("payload_too_large", "That request is too large.", 413);
  if (!text.trim()) return {};
  try {
    const v = JSON.parse(text);
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("not an object");
    return v as Record<string, unknown>;
  } catch {
    throw new AppError("bad_json", "The request body isn't valid JSON.", 400);
  }
}

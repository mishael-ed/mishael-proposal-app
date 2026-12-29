import "server-only";
import { fileKind, MAX_SCAN_BYTES } from "../file-kind";
import type { User } from "../types";
import { extractFromFile } from "./ai";
import { AppError } from "./errors";
import { Run } from "./runs";
import { getStore } from "./store";

/** Copies the text out of a photo or PDF. Nothing is saved: the salesperson checks it first. */
export async function readScan(file: unknown, user: User) {
  if (user.role !== "salesperson") throw new AppError("forbidden", "Only the salesperson fills in an intake.", 403);
  if (!(file instanceof File) || !file.size) throw new AppError("bad_file", "Choose a photo or PDF that isn't empty.", 422);
  if (file.size > MAX_SCAN_BYTES) throw new AppError("bad_file", "That file is over 4 MB. Send fewer pages or a smaller photo.", 413);
  const data = new Uint8Array(await file.arrayBuffer());
  const kind = fileKind(data);
  if (!kind) throw new AppError("bad_file", "Only photos (JPG, PNG, WEBP, GIF) and PDFs can be scanned.", 422);

  const store = getStore();
  const run = await Run.start(store, null, "scan_file", user.email);
  try {
    run.at("ai");
    const text = (await extractFromFile(store, { runId: run.id }, kind, Buffer.from(data).toString("base64"))).trim();
    await run.succeed(`Scanned a ${kind} file: ${text.length.toLocaleString()} characters found`);
    return { text };
  } catch (e) {
    const err = await run.fail(e);
    if (err.code === "ai_truncated") err.message = "That file has too much text to read in one go. Split it and scan the parts.";
    throw err;
  }
}

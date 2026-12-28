import "server-only";
import { parseTranscript, verifyCandidates } from "../transcript";
import type { User } from "../types";
import { extractFromTranscript } from "./ai";
import { AppError } from "./errors";
import { Run } from "./runs";
import { getStore } from "./store";

/** Suggests intake values from a call transcript. Nothing is saved: the salesperson decides. */
export async function fillFromTranscript(text: unknown, user: User) {
  if (user.role !== "salesperson") throw new AppError("forbidden", "Only the salesperson fills in an intake.", 403);
  const parsed = parseTranscript(text);
  if (!parsed.lines) throw new AppError("bad_transcript", parsed.error!, 422);

  const store = getStore();
  const run = await Run.start(store, null, "transcript_fill", user.email);
  try {
    run.at("ai");
    const candidates = await extractFromTranscript(store, { runId: run.id }, parsed.lines);
    run.at("validate");
    const result = verifyCandidates(parsed.lines, candidates);
    await run.succeed(`Read ${parsed.lines.length} lines: ${result.suggestions.length} field(s) suggested, ${result.rejected.length} dropped`, { dropped: result.rejected });
    return result;
  } catch (e) {
    throw await run.fail(e);
  }
}

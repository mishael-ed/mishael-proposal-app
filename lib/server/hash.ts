import "server-only";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { canonicalIntake } from "../intake";
import { proposalMarkdown } from "../sections";
import type { Intake, Proposal } from "../types";

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const newId = () => randomUUID();
export const newToken = () => randomBytes(24).toString("base64url");

/** What makes a proposal unique: the same intake + material is the same proposal. */
export const fingerprint = (intake: Intake, material: string | null) => sha256(canonicalIntake(intake, material));

/** Hash of exactly what the client would receive. Approval is bound to this. */
export const contentHash = (p: Pick<Proposal, "intake" | "sections">) => sha256(proposalMarkdown(p));

export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(sha256(a));
  const bb = Buffer.from(sha256(b));
  return timingSafeEqual(ba, bb);
}

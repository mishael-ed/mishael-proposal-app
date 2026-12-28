import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { canonicalIntake } from "../intake";
import { proposalMarkdown } from "../sections";
import type { Intake, Proposal } from "../types";

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const newId = () => randomUUID();
export const newToken = () => randomBytes(24).toString("base64url");

/** What makes a proposal unique: the same salesperson, intake and material. */
export const fingerprint = (owner: string, intake: Intake, material: string | null) =>
  sha256(`owner=${owner}\n${canonicalIntake(intake, material)}`);

/** Hash of exactly what the client would receive, and where. Approval is bound to this. */
export const contentHash = (p: Pick<Proposal, "intake" | "sections">) => sha256(`to=${p.intake.client_email ?? ""}\n${proposalMarkdown(p)}`);

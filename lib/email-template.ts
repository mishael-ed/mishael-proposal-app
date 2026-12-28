import type { Intake } from "./types";

/**
 * Fills assets/client-email-template.md. Pure text, no AI.
 * With the PDF attached there is no link; when the email is sent by hand, the link is how the client gets the proposal.
 */
export function renderClientEmail(intake: Intake, proposalUrl: string, attached: boolean) {
  const subject = `Proposal for ${intake.company_name}`;
  const body = `Hi ${intake.client_name ?? "there"},

Thanks again for taking the time to speak with us. Based on our conversation, we have put together a customized proposal for your review.

${attached ? "You will find it attached to this email as a PDF." : `You can view the proposal here: ${proposalUrl}`}

This document outlines the project scope, timeline, pricing details, and recommended approach.

If you have any questions or would like to make adjustments, feel free to reach out. We are happy to iterate with you.

Looking forward to hearing your thoughts.

Best regards,

${intake.salesperson_name}

Koya Talent`;
  return { subject, body };
}

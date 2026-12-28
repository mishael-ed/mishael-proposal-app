import "server-only";
export { renderClientEmail } from "../email-template";
import { config } from "./config";
import { AppError } from "./errors";

export const emailMode = (): "email" | "export" => (config.resendKey() ? "email" : "export");

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const UNSURE = "The email service didn't give a clear answer, so the client may or may not have received it. Nothing will be resent automatically. A manager needs to check and decide.";

/** The refusals a person can fix themselves, said in words they can act on. */
export function plainReason(response: string) {
  if (/testing email address|example\.com/i.test(response)) return " The client address is a made-up example address. Change it to a real one and get it approved again.";
  if (/only send testing emails|verify a domain/i.test(response)) return " The email service is in test mode and only delivers to the account owner's address, until the company verifies its own domain.";
  return "";
}

/**
 * Sends through Resend. The idempotency key is derived from the approved content, so a retry
 * after a timeout (or a rerun after a crash) can't send the client a second copy.
 */
export async function sendEmail(args: { to: string; subject: string; body: string; idempotencyKey: string; attachment: { filename: string; content: Buffer } }): Promise<{ id: string }> {
  const key = config.resendKey();
  if (!key) throw new AppError("email_not_configured", "Email sending isn't configured (RESEND_API_KEY).", 503, { step: "email" });

  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.55;color:#1f2937">${esc(args.body)
    .split(/\n{2,}/)
    .map((p) => `<p>${p.replace(/\n/g, "<br>").replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>')}</p>`)
    .join("")}</div>`;

  let lastErr = "";
  let reason = "";
  // Once a request may have reached the service, a later refusal can't prove nothing was sent.
  let unsure = false;
  for (let attempt = 1; attempt <= 2; attempt++) {
    let res: Response;
    try {
      res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          "Idempotency-Key": args.idempotencyKey,
        },
        body: JSON.stringify({
          from: config.emailFrom(),
          to: [args.to],
          subject: args.subject,
          text: args.body,
          html,
          attachments: [{ filename: args.attachment.filename, content: args.attachment.content.toString("base64") }],
        }),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (e) {
      lastErr = `network: ${e instanceof Error ? e.message : String(e)}`;
      unsure = true;
      continue; // network/timeout: safe to retry thanks to the idempotency key
    }
    const text = await res.text().catch(() => "");
    if (res.ok) {
      try {
        const id = (JSON.parse(text) as { id?: string }).id;
        if (id) return { id };
      } catch {
        /* fall through */
      }
      throw new AppError("email_unsure", UNSURE, 502, { step: "email", detail: `accepted without a message id: ${text.slice(0, 300)}` });
    }
    lastErr = `HTTP ${res.status}: ${text.slice(0, 300)}`;
    reason = plainReason(text);
    // 409: the key was already used by an earlier request, which may well have gone out.
    if (res.status >= 500 || res.status === 409) unsure = true;
    if (res.status < 500 && res.status !== 429) break; // our request is wrong; retrying won't help
  }
  if (unsure) throw new AppError("email_unsure", UNSURE, 502, { step: "email", detail: lastErr });
  throw new AppError("email_failed", `The email to the client could not be sent. Nothing was delivered.${reason}`, 502, { step: "email", detail: lastErr });
}

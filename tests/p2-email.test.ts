import { afterEach, describe, expect, it, vi } from "vitest";
import { sendEmail } from "@/lib/server/email";

const args = { to: "a@example.org", subject: "s", body: "b", idempotencyKey: "k", attachment: { filename: "p.pdf", content: Buffer.from("x") } };
const answer = (status: number, body = "{}") => new Response(body, { status });
const code = async (...replies: (Response | Error)[]) => {
  process.env.RESEND_API_KEY = "test";
  let i = 0;
  vi.stubGlobal("fetch", async () => {
    const r = replies[Math.min(i++, replies.length - 1)];
    if (r instanceof Error) throw r;
    return r.clone();
  });
  return sendEmail(args).then(() => "sent", (e) => e.code as string);
};
afterEach(() => vi.unstubAllGlobals());

describe("an unclear answer from the email service is not 'not sent'", () => {
  it("a clear refusal means nothing was sent", async () => {
    expect(await code(answer(422))).toBe("email_failed");
    expect(await code(answer(401))).toBe("email_failed");
    expect(await code(answer(429))).toBe("email_failed");
  });
  it("timeouts, server errors and unreadable successes are unsure", async () => {
    expect(await code(new Error("timeout"))).toBe("email_unsure");
    expect(await code(answer(500))).toBe("email_unsure");
    expect(await code(answer(200, "oops"))).toBe("email_unsure");
    expect(await code(new Error("timeout"), answer(409))).toBe("email_unsure");
  });
  it("a retry that succeeds is sent", async () => {
    expect(await code(new Error("timeout"), answer(200, '{"id":"m1"}'))).toBe("sent");
  });
});

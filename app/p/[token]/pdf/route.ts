import { CLIENT_VISIBLE } from "@/lib/types";
import { AppError, describe } from "@/lib/server/errors";
import { rateLimit } from "@/lib/server/ratelimit";
import { clientPdf } from "@/lib/server/pdf";
import { getStore } from "@/lib/server/store";

/** The client's PDF. Same rule as the page: only the frozen, approved document. */
export async function GET(req: Request, ctx: RouteContext<"/p/[token]/pdf">) {
  try {
    // Each download builds the PDF afresh, so a public link must not be able to keep the server busy.
    rateLimit(req, "client_pdf", 20);
    const { token } = await ctx.params;
    const p = /^[A-Za-z0-9_-]{20,64}$/.test(token) ? await getStore().getByToken(token) : null;
    if (!p || !p.final_document || !CLIENT_VISIBLE.includes(p.status) || p.revoked) {
      return new Response("Not found", { status: 404 });
    }
    const { filename, content } = await clientPdf(p);
    return new Response(new Uint8Array(content), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (e) {
    if (e instanceof AppError && e.status === 429) return new Response("Too many downloads in a short time. Please wait a minute and try again.", { status: 429 });
    console.error("[client pdf]", describe(e));
    return new Response("This proposal is temporarily unavailable. Please try again in a few minutes.", { status: 503 });
  }
}

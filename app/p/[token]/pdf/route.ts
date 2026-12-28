import { CLIENT_VISIBLE } from "@/lib/types";
import { describe } from "@/lib/server/errors";
import { clientPdf } from "@/lib/server/pdf";
import { getStore } from "@/lib/server/store";

/** The client's PDF. Same rule as the page: only the frozen, approved document. */
export async function GET(_req: Request, ctx: RouteContext<"/p/[token]/pdf">) {
  try {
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
    console.error("[client pdf]", describe(e));
    return new Response("This proposal is temporarily unavailable. Please try again in a few minutes.", { status: 503 });
  }
}

import { standaloneHtml } from "@/lib/document";
import { requireUser } from "@/lib/server/auth";
import { errorResponse } from "@/lib/server/errors";
import { fileSlug, proposalPdf } from "@/lib/server/pdf";
import { getProposalFor } from "@/lib/server/proposals";
import { proposalMarkdown, proposalTitle } from "@/lib/sections";

/**
 * Download the proposal. Anything not yet approved is stamped DRAFT, so an export can't be
 * passed off as the approved version.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/proposals/[id]/export">) {
  try {
    const { id } = await ctx.params;
    const p = await getProposalFor(id, await requireUser(req));
    const asked = new URL(req.url).searchParams.get("format");
    const format = asked === "pdf" || asked === "html" ? asked : "md";
    const final = p.final_document;
    const draft = !final;
    const markdown = final ? final.markdown : proposalMarkdown(p);
    const name = `${fileSlug(p.intake.company_name)}-proposal${draft ? "-DRAFT" : ""}.${format}`;
    if (format === "pdf") {
      const pdf = await proposalPdf(proposalTitle(p.intake), markdown, { draft });
      return new Response(new Uint8Array(pdf), {
        headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${name}"` },
      });
    }
    const body =
      format === "html"
        ? standaloneHtml(proposalTitle(p.intake), markdown, { draft })
        : (draft ? "> DRAFT. NOT APPROVED. Do not send to the client.\n\n" : "") + markdown;
    return new Response(body, {
      headers: {
        "Content-Type": format === "html" ? "text/html; charset=utf-8" : "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="${name}"`,
      },
    });
  } catch (e) {
    return errorResponse(e);
  }
}

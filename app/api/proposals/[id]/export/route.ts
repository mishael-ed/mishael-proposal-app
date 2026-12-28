import { standaloneHtml } from "@/lib/document";
import { requireUser } from "@/lib/server/auth";
import { errorResponse } from "@/lib/server/errors";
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
    const format = new URL(req.url).searchParams.get("format") === "html" ? "html" : "md";
    const final = p.final_document;
    const draft = !final;
    const markdown = final ? final.markdown : proposalMarkdown(p);
    const slug = (p.intake.company_name ?? "proposal").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "proposal";
    const name = `${slug}-proposal${draft ? "-DRAFT" : ""}.${format}`;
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

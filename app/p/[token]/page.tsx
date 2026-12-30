import { CLIENT_VISIBLE } from "@/lib/types";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DOCUMENT_CSS, proposalBodyHtml } from "@/lib/document";
import { getStore } from "@/lib/server/store";
import { DownloadLink } from "@/components/DownloadLink";

export const metadata: Metadata = { title: "Proposal", robots: { index: false, follow: false } };

/**
 * The client's view. It shows only the frozen, approved snapshot (final_document), never the
 * live draft. An unknown token, or a proposal that hasn't been approved and finalised, is a
 * plain 404 that reveals nothing.
 */
export default async function ClientProposal({ params }: PageProps<"/p/[token]">) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) notFound();
  let p;
  try {
    p = await getStore().getByToken(token);
  } catch (e) {
    console.error("[client page] store error:", e);
    return (
      <main className="mx-auto max-w-xl p-10 text-center text-stone-700">
        <p className="font-semibold">This proposal is temporarily unavailable.</p>
        <p className="text-sm">Please try again in a few minutes, or reply to the email you received.</p>
      </main>
    );
  }
  if (!p || !p.final_document || !CLIENT_VISIBLE.includes(p.status) || p.revoked) notFound();

  return (
    <main className="flex-1 bg-stone-50 px-5 py-10">
      <style>{DOCUMENT_CSS}</style>
      <div className="no-print mx-auto mb-6 flex max-w-[760px] flex-wrap justify-end gap-2">
        <DownloadLink href={`/p/${token}/pdf`} className="rounded-md bg-stone-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-stone-700">
          Download PDF
        </DownloadLink>
      </div>
      <article className="mx-auto max-w-[760px] rounded-lg bg-white p-8 shadow-sm sm:p-12" dangerouslySetInnerHTML={{ __html: proposalBodyHtml(p.final_document.markdown) }} />
    </main>
  );
}

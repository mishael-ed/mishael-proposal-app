"use client";
import { fmtTime } from "@/lib/client";
import { DOCUMENT_CSS, proposalBodyHtml } from "@/lib/document";
import type { KeptVersion } from "@/lib/types";
import { Card } from "./ui";

/** What was approved and sent, word for word, even after later edits. */
export function History({ versions }: { versions: KeptVersion[] }) {
  if (!versions.length) return null;
  return (
    <Card title="Approved and sent versions">
      <style>{DOCUMENT_CSS}</style>
      <ul className="space-y-2 text-sm">
        {[...versions].reverse().map((v) => (
          <li key={`${v.at}-${v.kind}`}>
            <details>
              <summary className="cursor-pointer">
                {v.kind === "sent" ? "Sent" : "Approved"} {fmtTime(v.at)} by {v.by}
              </summary>
              <p className="mt-1 text-xs text-stone-500">To: {v.client_email}</p>
              <div className="mt-2 max-h-96 overflow-auto rounded-md border border-stone-200 p-3 text-xs" dangerouslySetInnerHTML={{ __html: proposalBodyHtml(v.markdown) }} />
            </details>
          </li>
        ))}
      </ul>
    </Card>
  );
}

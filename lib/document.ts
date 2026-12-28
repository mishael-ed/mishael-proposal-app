// Standalone, printable HTML for a proposal. Used by the client page and the HTML export.
import { markdownToHtml } from "./markdown";

export const DOCUMENT_CSS = `
.proposal-doc{font-family:Georgia,'Times New Roman',serif;color:#1c1917;line-height:1.65;font-size:16px;max-width:760px;margin:0 auto}
.proposal-doc h1{font-size:2rem;line-height:1.2;margin:0 0 .75rem;font-weight:600}
.proposal-doc h2{font-size:1.3rem;margin:2.2rem 0 .6rem;padding-top:1rem;border-top:1px solid #e7e5e4;font-weight:600}
.proposal-doc h3{font-size:1.05rem;margin:1.4rem 0 .4rem;font-weight:600}
.proposal-doc p{margin:.6rem 0}
.proposal-doc ul,.proposal-doc ol{margin:.6rem 0 .6rem 1.4rem;padding:0}
.proposal-doc ul{list-style:disc}.proposal-doc ol{list-style:decimal}
.proposal-doc li{margin:.25rem 0}
.proposal-doc mark.gap{background:#fde68a;color:#78350f;padding:0 .25rem;border-radius:3px;font-family:system-ui,sans-serif;font-size:.85em}
.proposal-doc .watermark{border:2px solid #b91c1c;color:#b91c1c;padding:.5rem .75rem;font-family:system-ui,sans-serif;font-weight:700;margin-bottom:1.5rem}
@media print{.no-print{display:none!important}body{background:#fff}.proposal-doc{max-width:none}}
`;

export function proposalBodyHtml(markdown: string, opts: { draft?: boolean } = {}): string {
  const mark = opts.draft
    ? `<div class="watermark">DRAFT. NOT APPROVED. Do not send to the client.</div>`
    : "";
  return `<div class="proposal-doc">${mark}${markdownToHtml(markdown)}</div>`;
}

export function standaloneHtml(title: string, markdown: string, opts: { draft?: boolean } = {}): string {
  const safeTitle = title.replace(/[<>&"]/g, "");
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${safeTitle}</title><style>body{margin:0;padding:48px 24px;background:#fafaf9}${DOCUMENT_CSS}</style></head>
<body>${proposalBodyHtml(markdown, opts)}</body></html>`;
}

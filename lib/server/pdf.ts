import "server-only";
import path from "node:path";
import PDFDocument from "pdfkit";
import { pdfSafe } from "../pdf-text";
import { proposalTitle } from "../sections";
import type { Proposal } from "../types";

/**
 * Renders proposal markdown (the same frozen text the client page shows) to a PDF.
 * A Unicode font is embedded because PDF's built-in fonts can't print "₦" or names like "Ọlá".
 */
const font = (file: string) => path.join(process.cwd(), "node_modules", "dejavu-fonts-ttf", "ttf", file);
const REGULAR = font("DejaVuSerif.ttf");
const BOLD = font("DejaVuSerif-Bold.ttf");
// The serif has no Arabic; the sans in the same family does.
const ARABIC = /\p{Script=Arabic}/u;
const SANS = font("DejaVuSans.ttf");
const SANS_BOLD = font("DejaVuSans-Bold.ttf");
const face = (text: string, bold: boolean) => (ARABIC.test(text) ? (bold ? SANS_BOLD : SANS) : bold ? BOLD : REGULAR);
const INK = "#1c1917";
// Ligatures ("fi", "ff") look fine but copy and search as missing letters, so they are off.
const NO_LIGATURES = { features: { liga: false, clig: false, dlig: false } as unknown as PDFKit.Mixins.OpenTypeFeatures[] };
const MARGIN = 64;

const plain = (s: string) => s.replace(/\[\[NEEDS INPUT:\s*([^\]]*?)\s*\]\]/g, "[NEEDS INPUT: $1]");

export function proposalPdf(title: string, markdown: string, opts: { draft?: boolean; date?: string } = {}): Promise<Buffer> {
  // With a fixed date the same text always produces the same bytes. A retried send needs that:
  // Resend rejects a reused idempotency key if the attachment differs.
  const date = opts.date ? { CreationDate: new Date(opts.date) } : {};
  // `font` here stops PDFKit loading its built-in Helvetica files, which we don't use.
  const doc = new PDFDocument({ size: "A4", margin: MARGIN, bufferPages: true, font: REGULAR, info: { Title: title, Author: "Koya Talent", ...date } });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  const width = doc.page.width - MARGIN * 2;
  const room = (needed: number) => {
    if (doc.y + needed > doc.page.height - MARGIN) doc.addPage();
  };

  /** One block of text; **bold** runs switch font mid-line. */
  const write = (text: string, x: number, w: number, size = 10.5) => {
    const parts = plain(text).split(/\*\*([^*]+)\*\*/);
    const runs = parts.map((t, i) => ({ t, bold: i % 2 === 1 })).filter((r) => r.t);
    doc.fontSize(size).fillColor(INK);
    runs.forEach((r, i) => {
      const options = { ...NO_LIGATURES, width: w, lineGap: 3, continued: i < runs.length - 1 };
      doc.font(face(r.t, r.bold));
      if (i === 0) doc.text(r.t, x, doc.y, options);
      else doc.text(r.t, options);
    });
  };

  if (opts.draft) {
    doc.font(BOLD).fontSize(11).fillColor("#b91c1c").text("DRAFT. NOT APPROVED. Do not send to the client.", { width });
    doc.moveDown();
  }

  let number = 0;
  for (const raw of pdfSafe(markdown).replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trim();
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    const bullet = /^[-*•]\s+(.*)$/.exec(line);
    const ordered = /^\d+[.)]\s+(.*)$/.exec(line);
    if (!ordered && line) number = 0;

    if (!line) {
      doc.moveDown(0.45);
    } else if (heading) {
      const level = heading[1].length;
      const size = level === 1 ? 20 : level === 2 ? 13.5 : 11.5;
      room(70); // don't strand a heading at the foot of a page
      if (level === 2) {
        doc.moveDown(0.6);
        doc.moveTo(MARGIN, doc.y).lineTo(MARGIN + width, doc.y).lineWidth(0.5).strokeColor("#d6d3d1").stroke();
        doc.moveDown(0.6);
      }
      doc.font(face(heading[2], true)).fontSize(size).fillColor(INK).text(plain(heading[2]), MARGIN, doc.y, { ...NO_LIGATURES, width });
      doc.moveDown(0.3);
    } else if (bullet || ordered) {
      room(30);
      const marker = ordered ? `${++number}.` : "•";
      const y = doc.y;
      doc.font(REGULAR).fontSize(10.5).fillColor(INK).text(marker, MARGIN + 6, y, { lineBreak: false });
      doc.y = y;
      write((bullet ?? ordered)![1], MARGIN + 24, width - 24);
      doc.moveDown(0.15);
    } else {
      room(20);
      write(line, MARGIN, width);
    }
  }

  const { count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0; // otherwise text in the margin starts a new page
    doc.font(REGULAR).fontSize(8).fillColor("#a8a29e");
    doc.text(`Koya Talent  ·  Page ${i + 1} of ${count}`, MARGIN, doc.page.height - 40, { width, align: "center", lineBreak: false });
  }
  doc.end();
  return done;
}

/** The client's copy of an approved proposal: the same file whether downloaded or emailed. */
export async function clientPdf(p: Proposal) {
  const content = await proposalPdf(proposalTitle(p.intake), p.final_document!.markdown, { date: p.approval?.approved_at });
  return { filename: `${fileSlug(p.intake.company_name)}-proposal.pdf`, content };
}

/** Safe, readable download name: "brightpath-logistics-proposal.pdf". */
export function fileSlug(company: string | null) {
  return (company ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "proposal";
}

// What a scanned file really is, from its first bytes. Pure.

/** The host refuses requests over 4.5 MB, so files are capped a little below it. */
export const MAX_SCAN_BYTES = 4 * 1024 * 1024;

export type FileKind = "image/png" | "image/jpeg" | "image/gif" | "image/webp" | "application/pdf";

export function fileKind(b: Uint8Array): FileKind | null {
  const at = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b[0] === 0x89 && at(1, 4) === "PNG") return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (at(0, 4) === "GIF8") return "image/gif";
  if (at(0, 4) === "RIFF" && at(8, 12) === "WEBP") return "image/webp";
  if (at(0, 5) === "%PDF-") return "application/pdf";
  return null;
}

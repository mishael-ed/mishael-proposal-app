import { describe, expect, it } from "vitest";
import { fileKind, MAX_SCAN_BYTES } from "@/lib/file-kind";

const bytes = (...n: number[]) => new Uint8Array([...n, ...Array(12).fill(0)]);
const ascii = (s: string) => new Uint8Array([...s].map((c) => c.charCodeAt(0)));

describe("a file to scan is judged by its contents, not its name", () => {
  it.each([
    ["image/png", bytes(0x89, 0x50, 0x4e, 0x47)],
    ["image/jpeg", bytes(0xff, 0xd8, 0xff)],
    ["image/gif", ascii("GIF89a......")],
    ["image/webp", ascii("RIFF....WEBP")],
    ["application/pdf", ascii("%PDF-1.7....")],
  ])("knows %s", (kind, b) => expect(fileKind(b)).toBe(kind));
  it("refuses anything else", () => {
    expect(fileKind(ascii("Just some text"))).toBeNull();
    expect(fileKind(ascii("RIFF....WAVE"))).toBeNull();
    expect(fileKind(new Uint8Array())).toBeNull();
  });
  it("keeps under the host's 4.5 MB request limit", () => expect(MAX_SCAN_BYTES).toBeLessThan(4.5 * 1024 * 1024));
});

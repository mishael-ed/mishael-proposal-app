"use client";
import { useState, type ChangeEvent } from "react";
import type { ApiErrorBody } from "@/lib/types";
import { MAX_SCAN_BYTES } from "@/lib/file-kind";
import { startActivity } from "@/lib/activity";
import { Progress } from "./Progress";
import { tileCls, TileIcon, TileText, tileIcon } from "./ui";

const LONGEST_SIDE = 2000;

/** Phone photos are often several MB. Claude doesn't need that much, so they are shrunk first. */
async function shrink(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/") || file.type === "image/gif") return file;
  const image = await createImageBitmap(file);
  const scale = Math.min(1, LONGEST_SIDE / Math.max(image.width, image.height));
  if (scale === 1 && file.size <= MAX_SCAN_BYTES) return file;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("no image"))), "image/jpeg", 0.85));
}

/** Upload a photo or PDF; its text is added to the supporting material. */
export function ScanFile({ onText }: { onText: (name: string, text: string) => string }) {
  // The file being worked on, and whether it is still being got ready or is with the server.
  const [job, setJob] = useState<{ name: string; sent: boolean } | null>(null);
  const busy = !!job;
  const [note, setNote] = useState<string | null>(null);

  const scan = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setNote(null);
    setJob({ name: file.name, sent: false });
    const done = startActivity();
    try {
      const body = new FormData();
      body.append("file", await shrink(file), file.name);
      if ((body.get("file") as File).size > MAX_SCAN_BYTES) return setNote("That file is over 4 MB. Send fewer pages or a smaller photo.");
      setJob({ name: file.name, sent: true });
      const res = await fetch("/api/ocr", { method: "POST", body });
      const json = (await res.json()) as { text?: string } & Partial<ApiErrorBody>;
      if (res.status === 401) return setNote("Your session ended. Sign in again in another tab, then choose the file again.");
      if (!res.ok) return setNote(json.error?.message ?? "The file couldn't be read.");
      setNote(json.text ? onText(file.name, json.text) : `No text was found in "${file.name}".`);
    } catch {
      setNote(`"${file.name}" couldn't be read. Use a JPG, PNG or PDF, and check your connection.`);
    } finally {
      done();
      setJob(null);
    }
  };

  return (
    <div>
      <label className={`${tileCls} ${busy ? "pointer-events-none opacity-60" : ""}`}>
        <TileIcon>{tileIcon("M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M8 12h8")}</TileIcon>
        <TileText title={busy ? "Reading the file…" : "Scan a photo or PDF"} hint="Handwritten notes, screenshots or documents. Up to 4 MB." />
        <input type="file" accept="image/png,image/jpeg,image/webp,image/gif,application/pdf" onChange={scan} className="hidden" />
      </label>
      {job && <Progress key={String(job.sent)} className="mt-3" label={job.sent ? `Reading "${job.name}"…` : `Getting "${job.name}" ready…`} usual={job.sent ? 10 : 2} />}
      {note && <p className="anim-fade-up mt-2 text-xs font-medium text-stone-700">{note}</p>}
    </div>
  );
}

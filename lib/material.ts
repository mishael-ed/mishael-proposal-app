// Adding to a proposal's supporting material after it was drafted. Pure.
import { looksBinary, MAX_MATERIAL_CHARS } from "./intake";

export function appendMaterial(current: string | null, added: unknown, date: string): { material?: string; added?: string; error?: string } {
  const text = typeof added === "string" ? added.replace(/\r\n/g, "\n").trim() : "";
  if (!text) return { error: "Nothing to add." };
  if (looksBinary(text)) return { error: "That isn't readable text. Save the file as UTF-8, or scan it instead." };
  // Already saved: don't store it twice, but it can still be worked into the sections.
  if (current?.includes(text)) return { material: current, added: text };
  const material = [current, `--- Added ${date} ---\n${text}`].filter(Boolean).join("\n\n");
  if (material.length > MAX_MATERIAL_CHARS) {
    return { error: `The notes would be ${material.length.toLocaleString()} characters; the limit is ${MAX_MATERIAL_CHARS.toLocaleString()}. Add only the relevant part.` };
  }
  return { material, added: text };
}

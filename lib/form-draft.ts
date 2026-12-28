// Keeps the half-filled intake form in the browser, per account, until a draft is generated.
export interface FormDraft {
  form: Record<string, string>;
  material: string;
}

type Storage = Pick<globalThis.Storage, "getItem" | "setItem" | "removeItem">;
const key = (email: string) => `proposal-form:${email}`;

export function saveDraft(storage: Storage, email: string, draft: FormDraft) {
  const empty = !draft.material.trim() && Object.values(draft.form).every((v) => !v.trim());
  try {
    if (empty) storage.removeItem(key(email));
    else storage.setItem(key(email), JSON.stringify(draft));
  } catch {
    // Storage full or blocked: the form still works, it just isn't kept.
  }
}

export function readDraft(storage: Storage, email: string): FormDraft | null {
  try {
    const d = JSON.parse(storage.getItem(key(email)) ?? "null");
    return d && typeof d.form === "object" && typeof d.material === "string" ? d : null;
  } catch {
    return null;
  }
}

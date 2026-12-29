import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/client";
import { readDraft, saveDraft } from "@/lib/form-draft";

const storage = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

describe("A15: the new-proposal form survives a closed tab", () => {
  it("comes back for the same account only", () => {
    const s = storage();
    saveDraft(s, "a@x.com", { form: { company_name: "Acme" }, material: "notes" });
    expect(readDraft(s, "a@x.com")).toEqual({ form: { company_name: "Acme" }, material: "notes" });
    expect(readDraft(s, "b@x.com")).toBeNull();
  });
  it("is removed when everything is empty, and junk is ignored", () => {
    const s = storage();
    saveDraft(s, "a@x.com", { form: { company_name: "Acme" }, material: "" });
    saveDraft(s, "a@x.com", { form: { company_name: "" }, material: " " });
    expect(readDraft(s, "a@x.com")).toBeNull();
    s.setItem("proposal-form:a@x.com", "{not json");
    expect(readDraft(s, "a@x.com")).toBeNull();
  });
});

describe("G9: an expired session doesn't throw away typed text", () => {
  afterEach(() => vi.unstubAllGlobals());
  const run = async (method: string) => {
    const location = { pathname: "/proposals/1", href: "" };
    vi.stubGlobal("window", { location });
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ error: { code: "unauthorized", message: "Sign in first." } }), { status: 401 }));
    const r = await api("/api/x", { method });
    return { r, location };
  };
  it("stays on the page when saving, and says what to do", async () => {
    const { r, location } = await run("PATCH");
    expect(location.href).toBe("");
    expect(!r.ok && r.error.message).toMatch(/Sign in again in another tab/);
  });
  it("still goes to sign-in when only reading", async () => {
    expect((await run("GET")).location.href).toMatch(/^\/login/);
  });
});

describe("notes on the use-my-notes screen are kept too", () => {
  it("keeps the notes and what was last read, and counts them as unfinished work", () => {
    const s = storage();
    saveDraft(s, "a@x.com", { form: { company_name: "" }, material: "", notes: "Met Ngozi at Palm Ridge", notesRead: "Met Ngozi" });
    expect(readDraft(s, "a@x.com")).toMatchObject({ notes: "Met Ngozi at Palm Ridge", notesRead: "Met Ngozi" });
    saveDraft(s, "a@x.com", { form: { company_name: "" }, material: "", notes: " " });
    expect(readDraft(s, "a@x.com")).toBeNull();
  });
});

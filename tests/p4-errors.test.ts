import { describe, expect, it, vi } from "vitest";
import { AppError, describe as summarise, errorResponse } from "@/lib/server/errors";

const body = async (e: unknown) => JSON.stringify(await errorResponse(e).json());

describe("errors never expose secrets", () => {
  // Made-up values, assembled here so the secret scan of the repository stays meaningful.
  const keys = [["sk-ant", "api03-AAAAbbbbCCCC1234"].join("-"), ["sb", "secret", "AbCd1234efgh"].join("_"), ["re", "AbCd1234_xyzXYZ987654"].join("_"), ["Bearer", "abc123.payload.sig"].join(" ")];
  it.each(keys)("redacts %s in details and logs", async (k) => {
    expect(await body(new AppError("x", "Failed.", 502, { detail: `upstream said ${k}` }))).not.toContain(k);
    expect(summarise(new Error(`boom ${k}`))).not.toContain(k);
  });
  it("says nothing internal for an unexpected crash, but gives a reference", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const out = await body(new Error("connect ECONNREFUSED db.internal:5432 password=hunter2"));
    expect(out).not.toMatch(/hunter2|db\.internal/);
    expect(out).toMatch(/reference/i);
  });
});

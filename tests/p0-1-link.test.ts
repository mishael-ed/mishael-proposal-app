import { describe, expect, it } from "vitest";
import { publicUrlProblem } from "@/lib/public-url";

describe("P0-1: client links come from one public address", () => {
  it("refuses a missing, local or private address", () => {
    for (const bad of [null, "", "not a url", "http://localhost:3457", "https://127.0.0.1", "https://0.0.0.0:3000", "http://[::1]:3000", "https://192.168.1.4", "https://10.0.0.2", "https://172.20.1.1", "https://my-pc.local", "http://proposals.example.com"]) {
      expect(publicUrlProblem(bad), String(bad)).not.toBeNull();
    }
  });
  it("accepts a public https address", () => {
    expect(publicUrlProblem("https://mishael-proposal-app.vercel.app")).toBeNull();
  });
});

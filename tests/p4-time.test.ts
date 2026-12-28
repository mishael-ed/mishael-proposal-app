import { describe, expect, it } from "vitest";
import { fmtTime } from "@/lib/client";

describe("times are shown in Lagos, whatever the viewer's computer says", () => {
  it("adds the hour to a UTC instant", () => expect(fmtTime("2026-12-28T23:30:00Z")).toMatch(/29 Dec.*00:30/));
});

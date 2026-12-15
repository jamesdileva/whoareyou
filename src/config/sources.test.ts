import { describe, expect, it } from "vitest";
import { SOURCES } from "./sources";

describe("sources config", () => {
  it("has unique ids and https official URLs", () => {
    const ids = SOURCES.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of SOURCES) {
      expect(s.officialUrl.startsWith("https://")).toBe(true);
    }
  });

  it("Google and Meta are available with wizard content", () => {
    for (const id of ["google_takeout", "meta"] as const) {
      const source = SOURCES.find((s) => s.id === id);
      expect(source?.available).toBe(true);
      expect(source?.steps.length).toBeGreaterThan(0);
      expect(source?.checklist.length).toBeGreaterThan(0);
      expect(source?.expectedPatterns.length).toBeGreaterThan(0);
    }
  });
});

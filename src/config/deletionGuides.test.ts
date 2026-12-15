import { describe, expect, it } from "vitest";
import { DELETION_GUIDES } from "./deletionGuides";

describe("deletion guides config", () => {
  it("has unique ids, https URLs, and non-empty steps", () => {
    const ids = DELETION_GUIDES.map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThanOrEqual(8);
    for (const guide of DELETION_GUIDES) {
      expect(guide.url.startsWith("https://"), guide.id).toBe(true);
      expect(guide.steps.length).toBeGreaterThan(0);
      expect(guide.scope.length).toBeGreaterThan(0);
    }
  });
});

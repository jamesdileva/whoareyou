import { describe, expect, it } from "vitest";
import { validateExport } from "./validateExport";

describe("validateExport", () => {
  it("flags an HTML Meta export with re-request guidance", () => {
    const result = validateExport("meta", [
      { name: "facebook/ads_and_businesses/ad_interests.html" },
      { name: "facebook/about_you/profile_information.html" },
    ]);
    expect(result.format).toBe("html");
    const formatCheck = result.checks.find((c) => c.id === "format");
    expect(formatCheck?.status).toBe("error");
    expect(formatCheck?.detail).toContain("JSON");
  });

  it("accepts a complete JSON Meta export at 100% coverage", () => {
    const result = validateExport("meta", [
      { name: "ads_and_businesses/ad_interests.json" },
      { name: "about_you/profile_information.json" },
      { name: "interactions/likes_and_reactions.json" },
      { name: "your_topics/your_topics.json" },
    ]);
    expect(result.format).toBe("json");
    expect(result.coveragePct).toBe(100);
    expect(result.checks.every((c) => c.status === "ok")).toBe(true);
  });

  it("detects gaps in split Google Takeout parts", () => {
    const result = validateExport("google_takeout", [
      { name: "takeout-20260101T000000Z-001.zip" },
      { name: "takeout-20260101T000000Z-003.zip" },
    ]);
    const splitCheck = result.checks.find((c) => c.id === "split-parts");
    expect(splitCheck?.status).toBe("error");
    expect(splitCheck?.detail).toContain("002");
  });

  it("passes consecutive split parts", () => {
    const result = validateExport("google_takeout", [
      { name: "takeout-20260101T000000Z-001.zip" },
      { name: "takeout-20260101T000000Z-002.zip" },
    ]);
    expect(result.checks.find((c) => c.id === "split-parts")?.status).toBe("ok");
  });

  it("explains an empty MyActivity.json instead of failing", () => {
    const result = validateExport("google_takeout", [
      { name: "Takeout/MyActivity.json", size: 2 },
      { name: "Takeout/SearchHistory.json", size: 4096 },
    ]);
    const emptyCheck = result.checks.find((c) => c.id === "empty-history");
    expect(emptyCheck?.status).toBe("warn");
    expect(emptyCheck?.detail).toContain("paused");
  });

  it("reports partial inventory as a coverage warning, not an error", () => {
    const result = validateExport("google_takeout", [
      { name: "Takeout/MyActivity.json", size: 2048 },
    ]);
    const inventory = result.checks.find((c) => c.id === "inventory");
    expect(inventory?.status).toBe("warn");
    expect(result.coveragePct).toBeGreaterThan(0);
    expect(result.coveragePct).toBeLessThan(100);
  });
});

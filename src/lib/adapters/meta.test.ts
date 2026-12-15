import { describe, expect, it } from "vitest";
import { parseMeta } from "./meta";

/** Synthetic DYI-shaped fixtures — invented people/activities only. */
const ts = (iso: string) => Date.parse(iso) / 1000; // Meta DYI uses epoch seconds

function metaEntries(): Record<string, string> {
  return {
    "ads_and_businesses/ad_interests.json": JSON.stringify({
      ad_interests: [
        { interest: "Camping", timestamp: ts("2026-01-05T12:00:00Z") },
        { interest: "Mechanical keyboards", timestamp: ts("2026-02-05T12:00:00Z") },
        "Trail running", // undated: listed, not signalled
        { interest: "Camping", timestamp: ts("2026-01-05T12:00:00Z") }, // dup
      ],
    }),
    "searches/your_search_history.json": JSON.stringify([
      { title: "best trail shoes 2026", timestamp: ts("2026-01-10T09:00:00Z") },
      { name: "how to sharpen kitchen knives", timestamp: ts("2026-03-10T09:00:00Z") },
    ]),
    "videos_watched/videos_watched.json": JSON.stringify([
      { title: "Watched Vanlife in Iceland", timestamp: ts("2026-02-14T20:00:00Z") },
    ]),
    "interactions/likes_and_reactions.json": JSON.stringify([
      { title: "Fictional Trail Club", timestamp: ts("2026-03-01T18:00:00Z") },
    ]),
    "interactions/comments.json": JSON.stringify([
      { comment: "synthetic comment body", timestamp: ts("2026-03-02T18:00:00Z") },
    ]),
    "about_you/profile_information.json": JSON.stringify([
      { name: "Fictional Person", date_of_birth: "1990-01-01" },
    ]),
    "messages/inbox/photo.png": "binary-not-json",
  };
}

describe("parseMeta — synthetic DYI fixture", () => {
  const result = parseMeta(metaEntries());

  it("surfaces advertiser-stated interests as a distinct list", () => {
    expect(result.adInterests).toEqual(["Camping", "Mechanical keyboards", "Trail running"]);
    const adSignals = result.signals.filter((s) => s.domain === "advertiser-profile");
    expect(adSignals.map((s) => s.text)).toEqual(["Camping", "Mechanical keyboards"]);
  });

  it("extracts searches, videos, interactions with DYI epoch timestamps", () => {
    const byKind = (k: string) => result.signals.filter((s) => s.kind === k);
    expect(byKind("search_query").map((s) => s.text)).toEqual([
      "best trail shoes 2026",
      "how to sharpen kitchen knives",
    ]);
    expect(byKind("video_view").map((s) => s.text)).toEqual(["Vanlife in Iceland"]);
    expect(byKind("interaction").length).toBe(2);
    expect(byKind("search_query")[0].ts_bucket).toBe("2026-01");
  });

  it("never emits profile identifiers as signals", () => {
    expect(result.signals.some((s) => s.text.includes("Fictional Person"))).toBe(false);
    const profile = result.coverage.perFile.find((f) => f.file.includes("profile_information"));
    expect(profile?.signals).toBe(0);
    expect(result.coverage.filesFound.some((f) => f.includes("About you"))).toBe(true);
  });

  it("ignores unrecognized files and reports coverage", () => {
    expect(result.coverage.ignoredFiles).toBe(1);
    expect(result.coverage.filesMissing).toEqual([]);
    expect(result.coverage.dateFrom).toBe("2026-01");
    expect(result.coverage.dateTo).toBe("2026-03");
  });
});

describe("parseMeta — damage tolerance", () => {
  it("gives re-request-JSON guidance for HTML exports", () => {
    const result = parseMeta({ "ads_and_businesses/ad_interests.html": "<html>…</html>" });
    expect(result.coverage.perFile[0].error).toMatch(/HTML export.*JSON/);
  });

  it("continues past corrupt JSON in one file", () => {
    const entries = metaEntries();
    entries["searches/your_search_history.json"] = "{broken";
    const result = parseMeta(entries);
    expect(result.coverage.perFile.find((f) => f.file.includes("search"))?.error).toMatch(/could not parse/);
    expect(result.signals.length).toBeGreaterThan(0);
  });

  it("handles an empty export", () => {
    const result = parseMeta({});
    expect(result.signals).toEqual([]);
    expect(result.adInterests).toEqual([]);
    expect(result.coverage.filesFound).toEqual([]);
  });
});

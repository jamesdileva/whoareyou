import { describe, expect, it } from "vitest";
import { zipSync } from "fflate";
import { unzipTextEntries } from "../archive";
import { classifyDomain, parseGoogleTakeout } from "./google";

/**
 * Synthetic golden fixtures — invented people/queries only.
 * (Never real export data; see AGENTS.md.)
 */

function goldenEntries(): Record<string, string> {
  return {
    "Takeout/My Activity/MyActivity.json": JSON.stringify([
      { title: "Searched for godot ui anchors", time: "2026-03-14T23:12:00.000Z" },
      { title: "Searched for godot ui anchors", time: "2026-03-14T23:12:00.000Z" }, // dup
      { title: "Visited YouTube", time: "2026-03-14T23:13:00.000Z" }, // ignored kind
      { title: "Watched Some Video", time: "2026-03-15T01:00:00.000Z" }, // watch file exists -> skipped here
    ]),
    "Takeout/My Activity/Search/SearchHistory.json": JSON.stringify([
      { query: { name: "best mechanical keyboard under $80" }, time: "2026-04-01T10:00:00.000Z" },
      { query: "how does photosynthesis work", time: "not-a-date" }, // bad time -> skipped
    ]),
    "Takeout/YouTube and YouTube Music/history/watch-history.json": JSON.stringify([
      { title: "Watched Procedural cities devlog", time: "2026-05-02T22:30:00.000Z" },
      { title: "Lo-fi beats radio", time: "2025-12-31T05:00:00.000Z" },
    ]),
    "Takeout/Location History/Location History.json": JSON.stringify({
      locations: [
        { latitudeE7: 456_000_000, longitudeE7: -122_600_000, timestampMs: 1773000000000 },
        { latitudeE7: 456_100_000, longitudeE7: -122_500_000, timestampMs: 1773003600000 },
      ],
    }),
    "Takeout/Chrome/Chrome.json": JSON.stringify({
      bookmarks: [
        { name: "MDN Flexbox guide", url: "https://developer.mozilla.org/flexbox", time: "2026-02-10T09:00:00.000Z" },
        { name: "No time entry", url: "https://example.com/page" },
      ],
    }),
  };
}

describe("parseGoogleTakeout — golden fixture", () => {
  const result = parseGoogleTakeout(goldenEntries());

  it("finds all expected files with no gaps", () => {
    expect(result.coverage.filesMissing).toEqual([]);
    expect(result.coverage.filesFound).toHaveLength(5);
    expect(result.coverage.dateFrom).toBe("2025-12");
    expect(result.coverage.dateTo).toBe("2026-05");
  });

  it("extracts search signals and dedupes exact repeats", () => {
    const searches = result.signals.filter((s) => s.kind === "search_query");
    expect(searches.map((s) => s.text)).toEqual([
      "godot ui anchors",
      "best mechanical keyboard under $80",
    ]);
    // coarsened: month bucket + UTC hour, no raw timestamps anywhere
    expect(searches[0].ts_bucket).toBe("2026-03");
    expect(searches[0].hour_bucket).toBe(23);
  });

  it("uses the watch-history file for videos (no MyActivity double-count)", () => {
    const videos = result.signals.filter((s) => s.kind === "video_view");
    expect(videos.map((s) => s.text)).toEqual([
      "Procedural cities devlog",
      "Lo-fi beats radio",
    ]);
  });

  it("coarsens location to a ~1-degree grid with no precise coordinates", () => {
    const locations = result.signals.filter((s) => s.kind === "location_ping");
    expect(locations.length).toBeGreaterThan(0);
    for (const loc of locations) {
      expect(loc.place).toMatch(/^\d+°[NS] \d+°[EW] area$/);
      expect(loc.text).toBe("");
    }
  });

  it("extracts Chrome visits as interactions keyed by host domain", () => {
    const chrome = result.signals.filter((s) => s.domain.startsWith("web:"));
    expect(chrome.map((s) => s.text)).toEqual(["MDN Flexbox guide"]);
    expect(chrome[0].domain).toBe("web:developer.mozilla.org");
  });

  it("reports per-file counts", () => {
    const byFile = Object.fromEntries(result.coverage.perFile.map((f) => [f.file, f.signals]));
    expect(byFile["MyActivity.json"]).toBe(1);
    expect(byFile["WatchHistory.json"]).toBe(2);
  });
});

describe("parseGoogleTakeout — drift & damage tolerance", () => {
  it("continues past a corrupt JSON file and reports it", () => {
    const entries = goldenEntries();
    entries["Takeout/My Activity/MyActivity.json"] = "{not json";
    const result = parseGoogleTakeout(entries);
    const myActivity = result.coverage.perFile.find((f) => f.file === "MyActivity.json");
    expect(myActivity?.error).toMatch(/could not parse JSON/);
    expect(result.signals.length).toBeGreaterThan(0);
  });

  it("reports a missing Chrome.json as a coverage gap, not a crash", () => {
    const entries = goldenEntries();
    delete entries["Takeout/Chrome/Chrome.json"];
    const result = parseGoogleTakeout(entries);
    expect(result.coverage.filesMissing).toContain("Chrome.json");
    expect(result.signals.length).toBeGreaterThan(0);
  });

  it("tolerates wrapped/object drift shapes", () => {
    const result = parseGoogleTakeout({
      "Takeout/search-history.json": JSON.stringify({
        events: [{ query: "sourdough starter schedule", time: "2026-01-05T08:00:00.000Z" }],
      }),
    });
    expect(result.signals).toHaveLength(1);
    expect(result.signals[0].text).toBe("sourdough starter schedule");
  });

  it("handles an empty export", () => {
    const result = parseGoogleTakeout({});
    expect(result.signals).toEqual([]);
    expect(result.coverage.filesFound).toEqual([]);
    expect(result.coverage.dateFrom).toBeNull();
  });
});

describe("classifyDomain", () => {
  it("buckets common intents", () => {
    expect(classifyDomain("godot shader compiler error")).toBe("technical/code");
    expect(classifyDomain("best running shoes sale $89")).toBe("e-commerce");
    expect(classifyDomain("index fund expense ratio")).toBe("finance");
    expect(classifyDomain("photosynthesis tutorial for kids")).toBe("education");
    expect(classifyDomain("something entirely unclassifiable")).toBe("web");
  });
});

describe("zip roundtrip (extractor → adapter)", () => {
  it("parses a generated synthetic Takeout zip", async () => {
    const zip = zipSync({
      "Takeout/My Activity/MyActivity.json": new TextEncoder().encode(
        JSON.stringify([
          { title: "Searched for blender sculpting brushes", time: "2026-06-01T14:00:00.000Z" },
        ]),
      ),
      "Takeout/photos/photo.png": new Uint8Array([1, 2, 3]), // binary -> skipped
      "../evil.json": new TextEncoder().encode("{}"), // zip-slip -> skipped
    });
    const { entries, skipped } = await unzipTextEntries(zip);
    expect(skipped.map((s) => s.path).sort()).toEqual([
      "../evil.json",
      "Takeout/photos/photo.png",
    ]);
    const asMap = Object.fromEntries(entries.map((e) => [e.path, e.text]));
    const result = parseGoogleTakeout(asMap);
    expect(result.signals).toHaveLength(1);
    expect(result.signals[0].text).toBe("blender sculpting brushes");
    expect(result.signals[0].domain).toBe("technical/code");
  });
});

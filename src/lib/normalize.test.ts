import { describe, expect, it } from "vitest";
import { parseGoogleTakeout } from "./adapters/google";
import { parseMeta } from "./adapters/meta";
import { mergeSignalStreams } from "./normalize";
import type { Signal } from "./signals";

/** Combined Google+Meta synthetic fixture → one coherent stream (Sprint 3 accept). */
function combined() {
  const google = parseGoogleTakeout({
    "Takeout/My Activity/Search/SearchHistory.json": JSON.stringify([
      { query: { name: "shared query text" }, time: "2026-01-10T09:00:00.000Z" },
      { query: { name: "google only search" }, time: "2026-02-10T09:00:00.000Z" },
      { query: { name: "another google search" }, time: "2026-03-10T09:00:00.000Z" },
    ]),
    "Takeout/Location History/Location History.json": JSON.stringify({
      locations: [{ latitudeE7: 456_000_000, longitudeE7: -122_600_000, timestampMs: Date.parse("2026-01-15T12:00:00Z") }],
    }),
  });
  const meta = parseMeta({
    "searches/your_search_history.json": JSON.stringify([
      // same text + same coarse time as the Google entry → cross-source dup
      { title: "shared query text", timestamp: Date.parse("2026-01-10T09:30:00Z") / 1000 },
      { title: "meta only search", timestamp: Date.parse("2026-01-20T09:00:00Z") / 1000 },
      { title: "meta march search", timestamp: Date.parse("2026-03-20T09:00:00Z") / 1000 },
    ]),
    "ads_and_businesses/ad_interests.json": JSON.stringify({
      ad_interests: [{ interest: "Camping", timestamp: Date.parse("2026-02-01T12:00:00Z") / 1000 }],
    }),
  });
  return { google, meta };
}

describe("mergeSignalStreams — combined Google+Meta fixture", () => {
  const { google, meta } = combined();
  const merged = mergeSignalStreams([
    { source: "google_takeout", signals: google.signals },
    { source: "meta", signals: meta.signals },
  ]);

  it("produces one coherent, sorted stream with cross-source dedupe", () => {
    expect(merged.duplicatesRemoved).toBe(1);
    const shared = merged.signals.filter((s) => s.text === "shared query text");
    expect(shared).toHaveLength(1);
    const sorted = merged.signals.every((s, i, arr) => {
      if (i === 0) return true;
      const prev = arr[i - 1];
      return (
        prev.ts_bucket < s.ts_bucket ||
        (prev.ts_bucket === s.ts_bucket && prev.hour_bucket <= s.hour_bucket)
      );
    });
    expect(sorted).toBe(true);
    expect(merged.bySource.google_takeout).toBe(google.signals.length);
    expect(merged.bySource.meta).toBe(meta.signals.length - 1);
  });

  it("keeps advertiser interests and provenance intact", () => {
    expect(meta.adInterests).toEqual(["Camping"]);
    expect(merged.signals.some((s) => s.domain === "advertiser-profile")).toBe(true);
    expect(merged.signals.every((s) => s.v === 1)).toBe(true);
  });

  it("suggests same-person with inspectable reasons (user-overridable in UI)", () => {
    expect(merged.identitySuggestion.likelySame).toBe(true); // ≥3 overlapping months
    expect(merged.identitySuggestion.reasons.join(" ")).toMatch(/Overlapping/);
  });
});

describe("mergeSignalStreams — edge cases", () => {
  const blank: Signal = {
    v: 1, source: "x", kind: "search_query", text: "  ", domain: "web",
    ts_bucket: "2026-01", hour_bucket: 3, place: "", weight: 1,
  };

  it("filters empty-text non-location signals but keeps location pings", () => {
    const loc: Signal = { ...blank, kind: "location_ping", text: "", place: "46°N 123°W area" };
    const merged = mergeSignalStreams([{ source: "x", signals: [blank, loc] }]);
    expect(merged.filteredEmpty).toBe(1);
    expect(merged.signals).toHaveLength(1);
  });

  it("truncates overlong free text to the cap", () => {
    const long: Signal = { ...blank, text: "y".repeat(2000) };
    const merged = mergeSignalStreams([{ source: "x", signals: [long] }]);
    expect(merged.signals[0].text.length).toBe(500);
  });

  it("does not suggest same-person from a single source", () => {
    const merged = mergeSignalStreams([{ source: "x", signals: [{ ...blank, text: "hi" }] }]);
    expect(merged.identitySuggestion.likelySame).toBe(false);
  });
});

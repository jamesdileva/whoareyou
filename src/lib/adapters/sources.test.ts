import { describe, expect, it } from "vitest";
import { parseAmazon, parseApple, parseNetflix, parseSpotify, parseTikTok, parseX } from "./extra";

/** Synthetic fixtures per provider format (invented content only). */

describe("TikTok adapter", () => {
  it("extracts searches and videos from nested user_data shape", () => {
    const result = parseTikTok({
      "user_data.json": JSON.stringify({
        Activity: {
          "Search History": {
            "Search History": [
              { search_query: "best trail running shoes", search_time: "2026-01-05T12:00:00Z" },
            ],
          },
          "Video Browsing History": {
            VideoList: [{ title: "Vanlife Iceland drone tour", timestamp: 1767268800 }],
          },
        },
      }),
    });
    const searches = result.signals.filter((s) => s.kind === "search_query");
    const videos = result.signals.filter((s) => s.kind === "video_view");
    expect(searches.map((s) => s.text)).toEqual(["best trail running shoes"]);
    expect(videos.map((s) => s.text)).toEqual(["Vanlife Iceland drone tour"]);
    expect(result.coverage.filesMissing).toEqual([]);
  });

  it("tolerates corrupt JSON per file", () => {
    const result = parseTikTok({ "user_data.json": "{broken" });
    expect(result.signals).toEqual([]);
    expect(result.coverage.perFile[0].error).toMatch(/could not parse/);
  });
});

describe("X adapter", () => {
  it("unwraps window.YTD assignments and reads created_at", () => {
    const result = parseX({
      "data/tweet.js":
        'window.YTD.tweet.part0 = [{"tweet":{"full_text":"shipping day 42 of #buildinpublic","created_at":"Fri Oct 12 12:00:00 +0000 2018","id_str":"1"}}]',
      "data/like.js":
        'window.YTD.like.part0 = [{"like":{"fullText":"Interesting thread about local-first software","created_at":"Wed Jan 03 10:00:00 +0000 2024"}}]',
      "data/follower.js": 'window.YTD.follower.part0 = [{"follower":{"accountId":"9"}}]',
    });
    expect(result.signals).toHaveLength(2);
    expect(result.signals.map((s) => s.text).join(" ")).toContain("buildinpublic");
    expect(result.signals.every((s) => s.source === "x")).toBe(true);
    expect(result.coverage.filesFound).toEqual(["Posts & likes"]);
  });
});

describe("Spotify adapter", () => {
  it("handles extended streaming history (ts + track/artist)", () => {
    const result = parseSpotify({
      "Spotify Extended Streaming History.json": JSON.stringify([
        {
          ts: "2026-02-01T08:30:00Z",
          ms_played: 180000,
          master_metadata_track_name: "Midnight City",
          master_metadata_album_artist_name: "Fictional Band",
        },
      ]),
    });
    expect(result.signals).toHaveLength(1);
    expect(result.signals[0].text).toBe("Midnight City — Fictional Band");
    expect(result.signals[0].domain).toBe("media/audio");
    expect(result.signals[0].ts_bucket).toBe("2026-02");
  });

  it("handles legacy StreamingHistory0 shape (endTime/trackName)", () => {
    const result = parseSpotify({
      "StreamingHistory0.json": JSON.stringify([
        { endTime: "2023-05-01 21:15", artistName: "Old Band", trackName: "Old Song", msPlayed: 200000 },
      ]),
    });
    expect(result.signals[0].text).toBe("Old Song — Old Band");
  });
});

describe("Netflix adapter", () => {
  it("parses ViewingActivity CSV with quoted commas", () => {
    const result = parseNetflix({
      "ViewingActivity.csv":
        'Date,Title,TV Show/Video Title\n2026-01-02,"Some Movie, Director\'s Cut",\n2026-01-03,Another Show,',
    });
    expect(result.signals.map((s) => s.text)).toEqual(["Some Movie, Director's Cut", "Another Show"]);
    expect(result.signals[0].kind).toBe("video_view");
  });
});

describe("Amazon adapter", () => {
  it("extracts order products as e-commerce interactions", () => {
    const result = parseAmazon({
      "Retail/OrderHistory.json": JSON.stringify([
        { orderDate: "2026-03-01T10:00:00Z", productName: "Fictional Trail Shoes Size 10" },
        { orderDate: "2026-03-02T10:00:00Z", title: "Paperback Novel (Fictional)" },
      ]),
    });
    expect(result.signals).toHaveLength(2);
    expect(result.signals.every((s) => s.domain === "e-commerce")).toBe(true);
  });
});

describe("Apple adapter (skeletal)", () => {
  it("reads listening history JSON under Apple Music paths", () => {
    const result = parseApple({
      "Apple Music/ListeningHistory.json": JSON.stringify([
        { title: "Fictional Song", timestamp: "2026-04-01T09:00:00Z" },
      ]),
      "unrelated/readme.txt": "hello",
    });
    expect(result.signals).toHaveLength(1);
    expect(result.signals[0].domain).toBe("media/audio");
    expect(result.coverage.ignoredFiles).toBe(1);
  });
});

describe("empty exports", () => {
  it("all adapters return no signals and honest missing coverage", () => {
    for (const parse of [parseTikTok, parseX, parseSpotify, parseNetflix, parseAmazon, parseApple]) {
      const result = parse({});
      expect(result.signals).toEqual([]);
      expect(result.coverage.filesFound).toEqual([]);
      expect(result.coverage.filesMissing.length).toBeGreaterThan(0);
    }
  });
});

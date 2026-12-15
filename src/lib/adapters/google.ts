import type { Signal, SignalKind } from "../signals";

/**
 * Google Takeout adapter (Sprint 2) — architecture.md §4 contract:
 * pure function over an entries map {path → text}, so it is fully testable
 * with synthetic fixtures and reusable by the worker.
 *
 * Design rules: tolerate format drift, coarsen timestamps/places, dedupe,
 * cap per-file signals, and report coverage instead of crashing.
 */

export interface FileCoverage {
  file: string;
  entriesParsed: number;
  signals: number;
  error?: string;
}

export interface GoogleParseResult {
  signals: Signal[];
  coverage: {
    filesFound: string[];
    filesMissing: string[];
    perFile: FileCoverage[];
    dateFrom: string | null;
    dateTo: string | null;
    truncatedFiles: string[];
  };
}

const SOURCE = "google_takeout";
const MAX_SIGNALS_PER_FILE = 20_000;
const MAX_LOCATION_SIGNALS = 5_000;

const CODE_RE = /\b(api|sdk|javascript|typescript|python|rust|golang|docker|kubernetes|github|regex|sql|html|css|shader|blender|godot|unity|unreal|linux|terminal|compiler|debug)\b/;
const COMMERCE_RE = /\b(buy|price|sale|deal|discount|coupon|order|shipping|cheapest|in stock)\b|\$\s?\d/;
const FINANCE_RE = /\b(stock|etf|index fund|credit card|loan|mortgage|interest rate|investing|budget)\b/;
const HEALTH_RE = /\b(symptom|doctor|clinic|diagnosis|vitamin|workout|yoga|insomnia|therapy)\b/;
const EDUCATION_RE = /\b(tutorial|course|lecture|how to|what is|explained)\b/;

export function classifyDomain(text: string, fallback = "web"): string {
  const t = text.toLowerCase();
  if (CODE_RE.test(t)) return "technical/code";
  if (FINANCE_RE.test(t)) return "finance";
  if (COMMERCE_RE.test(t)) return "e-commerce";
  if (HEALTH_RE.test(t)) return "health";
  if (EDUCATION_RE.test(t)) return "education";
  return fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function asNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** Takeout JSON is usually an array, sometimes wrapped in an object. */
function asArray(data: unknown): unknown[] {
  if (Array.isArray(data)) return data;
  if (isRecord(data)) {
    for (const key of ["events", "activities", "items", "locations", "bookmarks", "history", "data"]) {
      const value = data[key];
      if (Array.isArray(value)) return value;
    }
    const firstArray = Object.values(data).find((v) => Array.isArray(v));
    if (Array.isArray(firstArray)) return firstArray;
  }
  return [];
}

interface CoarseTime {
  ts_bucket: string;
  hour_bucket: number;
}

function coarsenTime(iso: string | undefined): CoarseTime | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return {
    ts_bucket: `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`,
    hour_bucket: date.getUTCHours(),
  };
}

function coarsenEpochMs(ms: number): CoarseTime {
  const date = new Date(ms);
  return {
    ts_bucket: `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`,
    hour_bucket: date.getUTCHours(),
  };
}

function basename(path: string): string {
  const parts = path.split(/[\\/]/);
  return (parts[parts.length - 1] ?? path).toLowerCase();
}

interface ExpectedFile {
  label: string;
  basenames: string[];
}

const EXPECTED_FILES: ExpectedFile[] = [
  { label: "MyActivity.json", basenames: ["myactivity.json"] },
  { label: "SearchHistory.json", basenames: ["searchhistory.json", "search-history.json"] },
  { label: "WatchHistory.json", basenames: ["watchhistory.json", "watch-history.json"] },
  { label: "Location History.json", basenames: ["location history.json", "timeline.json"] },
  { label: "Chrome.json", basenames: ["chrome.json"] },
];

function findEntry(paths: string[], basenames: string[]): string | undefined {
  const wanted = new Set(basenames);
  const candidates = paths.filter((p) => wanted.has(basename(p)));
  candidates.sort((a, b) => a.length - b.length);
  return candidates[0];
}

export function parseGoogleTakeout(entries: Record<string, string>): GoogleParseResult {
  const paths = Object.keys(entries);
  const signals: Signal[] = [];
  const seen = new Set<string>();
  const perFile: FileCoverage[] = [];
  const filesFound: string[] = [];
  const filesMissing: string[] = [];
  const truncatedFiles: string[] = [];

  function pushSignal(
    fileLabel: string,
    partial: Omit<Signal, "v" | "source" | "weight">,
  ): boolean {
    const key = `${partial.kind}|${partial.text.toLowerCase()}|${partial.ts_bucket}|${partial.hour_bucket}`;
    if (seen.has(key)) return false;
    seen.add(key);
    signals.push({ v: 1, source: SOURCE, weight: 1, ...partial });
    void fileLabel;
    return true;
  }

  function loadJson(expected: ExpectedFile): { label: string; data: unknown } | null {
    const path = findEntry(paths, expected.basenames);
    if (path === undefined) {
      filesMissing.push(expected.label);
      perFile.push({ file: expected.label, entriesParsed: 0, signals: 0, error: "not found in export" });
      return null;
    }
    filesFound.push(expected.label);
    try {
      return { label: expected.label, data: JSON.parse(entries[path]) as unknown };
    } catch (err) {
      perFile.push({
        file: expected.label,
        entriesParsed: 0,
        signals: 0,
        error: `could not parse JSON (${err instanceof Error ? err.message : String(err)}) — treating as corrupt/missing and continuing`,
      });
      return null;
    }
  }

  function finishFile(file: string, entriesParsed: number, before: number): void {
    perFile.push({ file, entriesParsed, signals: signals.length - before });
  }

  // Presence of a dedicated watch-history file decides MyActivity handling.
  const hasWatchFile = findEntry(paths, ["watchhistory.json", "watch-history.json"]) !== undefined;

  // --- MyActivity.json ------------------------------------------------------
  {
    const loaded = loadJson(EXPECTED_FILES[0]);
    if (loaded) {
      const before = signals.length;
      const items = asArray(loaded.data);
      let addedForFile = 0;
      for (const item of items) {
        if (!isRecord(item)) continue;
        const title = asString(item.title) ?? "";
        const time = coarsenTime(asString(item.time));
        if (!time) continue;
        const push = (
          kind: SignalKind,
          text: string,
        ) => {
          if (addedForFile >= MAX_SIGNALS_PER_FILE) return;
          if (pushSignal(loaded.label, { kind, text, domain: classifyDomain(text, kind === "video_view" ? "media/video" : "web"), ...time, place: "" })) {
            addedForFile++;
          }
        };
        if (title.startsWith("Searched for ")) {
          push("search_query", title.slice("Searched for ".length));
        } else if (!hasWatchFile && title.startsWith("Watched ")) {
          push("video_view", title.slice("Watched ".length));
        }
      }
      if (addedForFile >= MAX_SIGNALS_PER_FILE) truncatedFiles.push(loaded.label);
      finishFile(loaded.label, items.length, before);
    }
  }

  // --- SearchHistory.json ---------------------------------------------------
  {
    const loaded = loadJson(EXPECTED_FILES[1]);
    if (loaded) {
      const before = signals.length;
      const items = asArray(loaded.data);
      let addedForFile = 0;
      for (const item of items) {
        if (!isRecord(item)) continue;
        const queryField = item.query;
        const text =
          (isRecord(queryField) ? asString(queryField.name) : asString(queryField)) ??
          asString(item.name) ??
          "";
        const time = coarsenTime(asString(item.time) ?? asString(item.timestamp));
        if (!text || !time) continue;
        if (addedForFile < MAX_SIGNALS_PER_FILE) {
          if (pushSignal(loaded.label, { kind: "search_query", text, domain: classifyDomain(text), ...time, place: "" })) {
            addedForFile++;
          }
        }
      }
      if (addedForFile >= MAX_SIGNALS_PER_FILE) truncatedFiles.push(loaded.label);
      finishFile(loaded.label, items.length, before);
    }
  }

  // --- WatchHistory.json ------------------------------------------------------
  {
    const loaded = loadJson(EXPECTED_FILES[2]);
    if (loaded) {
      const before = signals.length;
      const items = asArray(loaded.data);
      let addedForFile = 0;
      for (const item of items) {
        if (!isRecord(item)) continue;
        let text = asString(item.title) ?? "";
        if (text.startsWith("Watched ")) text = text.slice("Watched ".length);
        const time = coarsenTime(asString(item.time) ?? asString(item.timestamp));
        if (!text || !time) continue;
        if (addedForFile < MAX_SIGNALS_PER_FILE) {
          if (pushSignal(loaded.label, { kind: "video_view", text, domain: classifyDomain(text, "media/video"), ...time, place: "" })) {
            addedForFile++;
          }
        }
      }
      if (addedForFile >= MAX_SIGNALS_PER_FILE) truncatedFiles.push(loaded.label);
      finishFile(loaded.label, items.length, before);
    }
  }

  // --- Location History.json --------------------------------------------------
  {
    const loaded = loadJson(EXPECTED_FILES[3]);
    if (loaded) {
      const before = signals.length;
      const items = asArray(loaded.data);
      const stride = Math.max(1, Math.ceil(items.length / MAX_LOCATION_SIGNALS));
      let addedForFile = 0;
      let parsed = 0;
      for (let i = 0; i < items.length; i += stride) {
        const item = items[i];
        if (!isRecord(item)) continue;
        const latE7 = asNumber(item.latitudeE7);
        const lngE7 = asNumber(item.longitudeE7);
        const lat = latE7 !== undefined ? latE7 / 1e7 : asNumber(item.latitude);
        const lng = lngE7 !== undefined ? lngE7 / 1e7 : asNumber(item.longitude);
        if (lat === undefined || lng === undefined) continue;
        const ms = asNumber(item.timestampMs);
        const time =
          ms !== undefined
            ? coarsenEpochMs(ms)
            : coarsenTime(asString(item.timestamp) ?? asString(item.time));
        if (!time) continue;
        parsed++;
        // ~1° grid cell: area-level only, never precise coordinates.
        const place = `${Math.abs(Math.round(lat))}°${lat >= 0 ? "N" : "S"} ${Math.abs(Math.round(lng))}°${lng >= 0 ? "E" : "W"} area`;
        if (pushSignal(loaded.label, { kind: "location_ping", text: "", domain: "location", ...time, place })) {
          addedForFile++;
        }
      }
      if (items.length > MAX_LOCATION_SIGNALS) truncatedFiles.push(loaded.label);
      finishFile(loaded.label, parsed, before);
      void addedForFile;
    }
  }

  // --- Chrome.json --------------------------------------------------------------
  {
    const loaded = loadJson(EXPECTED_FILES[4]);
    if (loaded) {
      const before = signals.length;
      let parsed = 0;
      let addedForFile = 0;
      const visit = (node: unknown, depth: number): void => {
        if (depth > 12 || addedForFile >= MAX_SIGNALS_PER_FILE) return;
        if (Array.isArray(node)) {
          for (const child of node) visit(child, depth + 1);
          return;
        }
        if (!isRecord(node)) return;
        const url = asString(node.url);
        if (url) {
          parsed++;
          const time = coarsenTime(asString(node.time) ?? asString(node.timestamp));
          const title = asString(node.title) ?? asString(node.name) ?? "";
          if (time && title) {
            let domain = "web";
            try {
              domain = `web:${new URL(url).hostname.replace(/^www\./, "")}`;
            } catch {
              // keep generic domain
            }
            if (pushSignal(loaded.label, { kind: "interaction", text: title, domain, ...time, place: "" })) {
              addedForFile++;
            }
          }
          return;
        }
        for (const value of Object.values(node)) visit(value, depth + 1);
      };
      visit(loaded.data, 0);
      if (addedForFile >= MAX_SIGNALS_PER_FILE) truncatedFiles.push(loaded.label);
      finishFile(loaded.label, parsed, before);
    }
  }

  const months = signals.map((s) => s.ts_bucket).sort();
  return {
    signals,
    coverage: {
      filesFound,
      filesMissing,
      perFile,
      dateFrom: months[0] ?? null,
      dateTo: months[months.length - 1] ?? null,
      truncatedFiles,
    },
  };
}

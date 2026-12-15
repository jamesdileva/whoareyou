import type { Signal, SignalKind } from "../signals";
import type { FileCoverage } from "./google";
import {
  asString,
  classifyDomain,
  coarsenTimestampValue,
  isRecord,
  signalKey,
  truncateText,
} from "./shared";

/**
 * Meta (Facebook/Instagram DYI, JSON) adapter — Sprint 3.
 * Pure function over an entries map, like the Google adapter.
 *
 * Category rules by path (order matters): advertiser files first, then
 * search, watched videos, profile (coverage-only), interactions.
 * The about-you/profile files are deliberately NOT emitted as signals:
 * they contain direct identifiers (name, birthdate, contacts) that have
 * no place in summaries. Advertiser-stated interests are returned as a
 * distinct list — they are what the platform *asserts*, not behavior.
 */

export interface MetaParseResult {
  signals: Signal[];
  /** Distinct advertiser-stated interests/topics ("what Meta says you are"). */
  adInterests: string[];
  coverage: {
    filesFound: string[];
    filesMissing: string[];
    perFile: FileCoverage[];
    dateFrom: string | null;
    dateTo: string | null;
    truncatedFiles: string[];
    ignoredFiles: number;
  };
}

const SOURCE = "meta";
const MAX_SIGNALS_PER_FILE = 20_000;

type Category = "ads" | "search" | "video" | "profile" | "interaction" | "other";

const CATEGORY_LABELS: Record<Exclude<Category, "other">, string> = {
  ads: "Ad interests (advertiser-stated)",
  search: "Searches",
  video: "Videos watched",
  profile: "About you (profile — counted, not emitted)",
  interaction: "Interactions",
};

function categorize(path: string): Category {
  const p = path.toLowerCase();
  if (
    p.includes("ads_and_businesses") ||
    p.includes("ad_interests") ||
    p.includes("ad_preferences") ||
    p.includes("your_topics") ||
    p.includes("advertisers")
  ) {
    return "ads";
  }
  if (p.includes("search")) return "search";
  if (p.includes("videos_watched") || p.includes("watch_history") || p.includes("watched")) {
    return "video";
  }
  if (p.includes("about_you") || p.includes("profile_information") || p.includes("personal_information")) {
    return "profile";
  }
  if (p.includes("interaction") || p.includes("likes") || p.includes("comment") || p.includes("reaction")) {
    return "interaction";
  }
  return "other";
}

const TEXT_KEYS = ["title", "name", "text", "value", "interest", "topic", "comment", "description"];
const TIME_KEYS = ["timestamp", "time", "creation_time", "created_at", "date"];

interface RawEntry {
  text: string;
  timeRaw: unknown;
}

function walk(node: unknown, collectBareStrings: boolean, depth: number, out: RawEntry[]): void {
  if (depth > 10) return;
  if (typeof node === "string") {
    if (collectBareStrings) out.push({ text: node, timeRaw: undefined });
    return;
  }
  if (Array.isArray(node)) {
    for (const child of node) walk(child, collectBareStrings, depth + 1, out);
    return;
  }
  if (!isRecord(node)) return;

  let text: string | undefined;
  for (const key of TEXT_KEYS) {
    text = asString(node[key]);
    if (text) break;
  }
  if (text) {
    let timeRaw: unknown;
    for (const key of TIME_KEYS) {
      if (node[key] !== undefined) {
        timeRaw = node[key];
        break;
      }
    }
    out.push({ text, timeRaw });
    return;
  }
  for (const value of Object.values(node)) walk(value, collectBareStrings, depth + 1, out);
}

export function parseMeta(entries: Record<string, string>): MetaParseResult {
  const paths = Object.keys(entries).sort();
  const signals: Signal[] = [];
  const seen = new Set<string>();
  const perFile: FileCoverage[] = [];
  const truncatedFiles: string[] = [];
  const presentCategories = new Set<Category>();
  const adInterestMap = new Map<string, string>(); // lower -> first-seen original
  let ignoredFiles = 0;

  for (const path of paths) {
    const category = categorize(path);
    if (category === "other") {
      ignoredFiles++;
      continue;
    }
    presentCategories.add(category);
    const raw = entries[path];

    if (raw.trimStart().startsWith("<")) {
      perFile.push({
        file: path,
        entriesParsed: 0,
        signals: 0,
        error: "looks like an HTML export — re-request from Meta as JSON (Sprint 1 wizard has the steps)",
      });
      continue;
    }

    let data: unknown;
    try {
      data = JSON.parse(raw) as unknown;
    } catch (err) {
      perFile.push({
        file: path,
        entriesParsed: 0,
        signals: 0,
        error: `could not parse JSON (${err instanceof Error ? err.message : String(err)}) — continuing`,
      });
      continue;
    }

    const rawEntries: RawEntry[] = [];
    walk(data, category === "ads", 0, rawEntries);

    if (category === "profile") {
      // Coverage only — identifiers never become signals (see header note).
      perFile.push({ file: path, entriesParsed: rawEntries.length, signals: 0 });
      continue;
    }

    const before = signals.length;
    let addedForFile = 0;
    for (const entry of rawEntries) {
      let text = truncateText(entry.text.trim());
      if (!text) continue;
      if (category === "video" && text.startsWith("Watched ")) text = text.slice("Watched ".length);

      if (category === "ads") {
        const key = text.toLowerCase();
        if (!adInterestMap.has(key)) adInterestMap.set(key, text);
      }

      const time = coarsenTimestampValue(entry.timeRaw);
      if (!time) continue; // undated entries still counted above (ads list)

      const kind: SignalKind =
        category === "search"
          ? "search_query"
          : category === "video"
            ? "video_view"
            : category === "ads"
              ? "topic_view"
              : "interaction";
      const domain =
        category === "ads"
          ? "advertiser-profile"
          : classifyDomain(text, category === "video" ? "media/video" : "web");

      const signal: Signal = {
        v: 1,
        source: SOURCE,
        kind,
        text,
        domain,
        ...time,
        place: "",
        weight: 1,
      };
      const key = signalKey(signal);
      if (seen.has(key)) continue;
      seen.add(key);
      if (addedForFile < MAX_SIGNALS_PER_FILE) {
        signals.push(signal);
        addedForFile++;
      }
    }
    if (rawEntries.length > 0 && addedForFile >= MAX_SIGNALS_PER_FILE) truncatedFiles.push(path);
    perFile.push({ file: path, entriesParsed: rawEntries.length, signals: signals.length - before });
  }

  const months = signals.map((s) => s.ts_bucket).sort();
  return {
    signals,
    adInterests: [...adInterestMap.values()].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())),
    coverage: {
      filesFound: [...presentCategories].map((c) => CATEGORY_LABELS[c as Exclude<Category, "other">]),
      filesMissing: (Object.keys(CATEGORY_LABELS) as Exclude<Category, "other">[])
        .filter((c) => !presentCategories.has(c))
        .map((c) => CATEGORY_LABELS[c]),
      perFile,
      dateFrom: months[0] ?? null,
      dateTo: months[months.length - 1] ?? null,
      truncatedFiles,
      ignoredFiles,
    },
  };
}

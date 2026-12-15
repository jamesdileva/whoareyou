import type { Signal, SignalKind } from "../signals";
import {
  asString,
  buildGenericResult,
  classifyDomain,
  coarsenTimestampValue,
  isRecord,
  signalKey,
  stripJsAssignmentWrapper,
  truncateText,
  walkEntries,
  type FileCoverage,
  type GenericParseResult,
} from "./shared";

/**
 * Phase 2 Sprint 12 adapters: TikTok, X, Spotify, Netflix, Amazon, Apple.
 * Same contract as Google/Meta (pure over an entries map {path → text}),
 * deliberately tolerant: provider export shapes drift constantly, and
 * several of these formats are only loosely documented — coverage notes
 * say what was (and wasn't) recognized instead of pretending precision.
 */

const MAX_SIGNALS_PER_FILE = 20_000;

function parseJson(text: string): unknown {
  return JSON.parse(text) as unknown;
}

function collectObjects(node: unknown, out: Record<string, unknown>[] = [], depth = 0): Record<string, unknown>[] {
  if (depth > 12) return out;
  if (Array.isArray(node)) {
    for (const child of node) collectObjects(child, out, depth + 1);
  } else if (isRecord(node)) {
    out.push(node);
    for (const value of Object.values(node)) collectObjects(value, out, depth + 1);
  }
  return out;
}

function firstString(record: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const v = asString(record[key]);
    if (v) return v;
  }
  return undefined;
}

function firstTimeRaw(record: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) if (record[key] !== undefined) return record[key];
  return undefined;
}

function hasAnyKey(record: Record<string, unknown>, keys: string[]): boolean {
  return keys.some((k) => record[k] !== undefined);
}

interface Sink {
  signals: Signal[];
  seen: Set<string>;
  truncated: string[];
}

function newSink(): Sink {
  return { signals: [], seen: new Set(), truncated: [] };
}

function pushTimed(
  sink: Sink,
  source: string,
  fileLabel: string,
  kind: SignalKind,
  textRaw: string,
  domain: string,
  timeRaw: unknown,
  addedForFile: { count: number },
): boolean {
  const time = coarsenTimestampValue(timeRaw);
  if (!time) return false;
  const text = truncateText(textRaw.trim());
  if (!text) return false;
  if (addedForFile.count >= MAX_SIGNALS_PER_FILE) {
    if (!sink.truncated.includes(fileLabel)) sink.truncated.push(fileLabel);
    return false;
  }
  const signal: Signal = { v: 1, source, kind, text, domain, ...time, place: "", weight: 1 };
  const key = signalKey(signal);
  if (sink.seen.has(key)) return false;
  sink.seen.add(key);
  sink.signals.push(signal);
  addedForFile.count++;
  return true;
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i++;
        } else inQuotes = false;
      } else current += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      cells.push(current);
      current = "";
    } else current += ch;
  }
  cells.push(current);
  return cells;
}

interface CsvTable {
  headers: string[];
  rows: string[][];
}

function parseCsv(text: string): CsvTable {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return { headers: [], rows: [] };
  const headers = splitCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
  return { headers, rows: lines.slice(1).map(splitCsvLine) };
}

function colIndex(headers: string[], candidates: string[]): number {
  return headers.findIndex((h) => candidates.some((c) => h.includes(c)));
}

/* --- TikTok --------------------------------------------------------------- */

export function parseTikTok(entries: Record<string, string>): GenericParseResult {
  const sink = newSink();
  const perFile: FileCoverage[] = [];
  let ignored = 0;
  let sawSearch = false;
  let sawVideo = false;

  for (const path of Object.keys(entries).sort()) {
    if (!path.toLowerCase().endsWith(".json")) {
      ignored++;
      continue;
    }
    const before = sink.signals.length;
    let data: unknown;
    try {
      data = parseJson(entries[path]);
    } catch (err) {
      perFile.push({ file: path, entriesParsed: 0, signals: 0, error: `could not parse JSON (${err instanceof Error ? err.message : String(err)})` });
      continue;
    }
    const walked = walkEntries(data, {
      textKeys: ["search_query", "query", "searchQuery", "video_title", "videoTitle", "title", "name", "text"],
      timeKeys: ["search_time", "timestamp", "time", "date", "created_at", "create_time"],
    });
    const added = { count: 0 };
    for (const entry of walked) {
      const isSearch = hasAnyKey(entry.record, ["search_query", "query", "searchQuery"]);
      const kind: SignalKind = isSearch ? "search_query" : "video_view";
      if (pushTimed(sink, "tiktok", path, kind, entry.text, classifyDomain(entry.text, kind === "video_view" ? "media/video" : "web"), entry.timeRaw, added)) {
        if (isSearch) sawSearch = true;
        else sawVideo = true;
      }
    }
    perFile.push({ file: path, entriesParsed: walked.length, signals: sink.signals.length - before });
  }

  const found = [
    ...(sawSearch ? ["Searches"] : []),
    ...(sawVideo ? ["Videos watched"] : []),
  ];
  return buildGenericResult(sink.signals, perFile, found, ["Searches", "Videos watched"], sink.truncated, ignored);
}

/* --- X (Twitter) ------------------------------------------------------------ */

export function parseX(entries: Record<string, string>): GenericParseResult {
  const sink = newSink();
  const perFile: FileCoverage[] = [];
  let ignored = 0;
  let saw = false;
  const relevant = (name: string) => /^(tweet|tweets|like|likes|favorite|favourites).*\.m?js$/i.test(name) || /^(tweet|like)/i.test(name);

  for (const path of Object.keys(entries).sort()) {
    const base = path.split(/[\\/]/).pop() ?? path;
    if (!relevant(base)) {
      ignored++;
      continue;
    }
    const before = sink.signals.length;
    let data: unknown;
    try {
      data = parseJson(stripJsAssignmentWrapper(entries[path]));
    } catch (err) {
      perFile.push({ file: path, entriesParsed: 0, signals: 0, error: `could not parse (${err instanceof Error ? err.message : String(err)})` });
      continue;
    }
    const walked = walkEntries(data, {
      textKeys: ["full_text", "fullText", "displayText", "display_text", "text", "title"],
      timeKeys: ["created_at", "timestamp", "time", "date"],
    });
    const added = { count: 0 };
    for (const entry of walked) {
      if (pushTimed(sink, "x", path, "interaction", entry.text, "x", entry.timeRaw, added)) saw = true;
    }
    perFile.push({ file: path, entriesParsed: walked.length, signals: sink.signals.length - before });
  }

  return buildGenericResult(sink.signals, perFile, saw ? ["Posts & likes"] : [], ["Posts & likes"], sink.truncated, ignored);
}

/* --- Spotify ------------------------------------------------------------------ */

export function parseSpotify(entries: Record<string, string>): GenericParseResult {
  const sink = newSink();
  const perFile: FileCoverage[] = [];
  let ignored = 0;
  let saw = false;

  for (const path of Object.keys(entries).sort()) {
    const lower = path.toLowerCase();
    if (!lower.endsWith(".json") || !(lower.includes("streaming") || lower.includes("spotify") || lower.includes("history"))) {
      ignored++;
      continue;
    }
    const before = sink.signals.length;
    let data: unknown;
    try {
      data = parseJson(entries[path]);
    } catch (err) {
      perFile.push({ file: path, entriesParsed: 0, signals: 0, error: `could not parse JSON (${err instanceof Error ? err.message : String(err)})` });
      continue;
    }
    const records = collectObjects(data);
    const added = { count: 0 };
    let parsed = 0;
    for (const record of records) {
      const track = firstString(record, ["master_metadata_track_name", "trackName", "track_name", "episode_title", "name", "title"]);
      if (!track) continue;
      parsed++;
      const artist = firstString(record, ["master_metadata_album_artist_name", "artistName", "artist_name", "artist"]);
      const text = artist ? `${track} — ${artist}` : track;
      const timeRaw = firstTimeRaw(record, ["ts", "endTime", "timestamp", "time", "date"]);
      if (pushTimed(sink, "spotify", path, "video_view", text, "media/audio", timeRaw, added)) saw = true;
    }
    perFile.push({ file: path, entriesParsed: parsed, signals: sink.signals.length - before });
  }

  return buildGenericResult(sink.signals, perFile, saw ? ["Listening history"] : [], ["Listening history"], sink.truncated, ignored);
}

/* --- Netflix ------------------------------------------------------------------ */

export function parseNetflix(entries: Record<string, string>): GenericParseResult {
  const sink = newSink();
  const perFile: FileCoverage[] = [];
  let ignored = 0;
  let saw = false;

  for (const path of Object.keys(entries).sort()) {
    const lower = path.toLowerCase();
    const before = sink.signals.length;
    if (lower.endsWith(".csv") && (lower.includes("viewing") || lower.includes("netflix") || lower.includes("history") || lower.includes("movie") || lower.includes("tv"))) {
      const { headers, rows } = parseCsv(entries[path]);
      const titleIdx = colIndex(headers, ["title"]);
      const dateIdx = colIndex(headers, ["date"]);
      if (titleIdx === -1 || dateIdx === -1) {
        perFile.push({ file: path, entriesParsed: rows.length, signals: 0, error: "CSV headers didn't include recognizable title/date columns" });
        continue;
      }
      const added = { count: 0 };
      for (const row of rows) {
        if (pushTimed(sink, "netflix", path, "video_view", row[titleIdx] ?? "", "media/video", row[dateIdx], added)) saw = true;
      }
      perFile.push({ file: path, entriesParsed: rows.length, signals: sink.signals.length - before });
    } else if (lower.endsWith(".json") && (lower.includes("netflix") || lower.includes("viewing"))) {
      let data: unknown;
      try {
        data = parseJson(entries[path]);
      } catch (err) {
        perFile.push({ file: path, entriesParsed: 0, signals: 0, error: `could not parse JSON (${err instanceof Error ? err.message : String(err)})` });
        continue;
      }
      const walked = walkEntries(data, {
        textKeys: ["title", "name", "video_title"],
        timeKeys: ["date", "timestamp", "time", "startTime"],
      });
      const added = { count: 0 };
      for (const entry of walked) {
        if (pushTimed(sink, "netflix", path, "video_view", entry.text, "media/video", entry.timeRaw, added)) saw = true;
      }
      perFile.push({ file: path, entriesParsed: walked.length, signals: sink.signals.length - before });
    } else {
      ignored++;
    }
  }

  return buildGenericResult(sink.signals, perFile, saw ? ["Viewing history"] : [], ["Viewing history"], sink.truncated, ignored);
}

/* --- Amazon --------------------------------------------------------------------- */

export function parseAmazon(entries: Record<string, string>): GenericParseResult {
  const sink = newSink();
  const perFile: FileCoverage[] = [];
  let ignored = 0;
  let saw = false;

  for (const path of Object.keys(entries).sort()) {
    const lower = path.toLowerCase();
    if (!lower.endsWith(".json") || !lower.includes("order")) {
      ignored++;
      continue;
    }
    const before = sink.signals.length;
    let data: unknown;
    try {
      data = parseJson(entries[path]);
    } catch (err) {
      perFile.push({ file: path, entriesParsed: 0, signals: 0, error: `could not parse JSON (${err instanceof Error ? err.message : String(err)})` });
      continue;
    }
    const records = collectObjects(data);
    const added = { count: 0 };
    let parsed = 0;
    for (const record of records) {
      const product = firstString(record, ["productName", "itemName", "product_title", "title", "name"]);
      if (!product) continue;
      parsed++;
      const timeRaw = firstTimeRaw(record, ["orderDate", "datePlaced", "timestamp", "time", "date"]);
      if (pushTimed(sink, "amazon", path, "interaction", product, "e-commerce", timeRaw, added)) saw = true;
    }
    perFile.push({ file: path, entriesParsed: parsed, signals: sink.signals.length - before });
  }

  return buildGenericResult(sink.signals, perFile, saw ? ["Orders"] : [], ["Orders"], sink.truncated, ignored);
}

/* --- Apple (skeletal; decrypted/unzipped exports only — see discussion) --------- */

export function parseApple(entries: Record<string, string>): GenericParseResult {
  const sink = newSink();
  const perFile: FileCoverage[] = [];
  let ignored = 0;
  let saw = false;

  for (const path of Object.keys(entries).sort()) {
    const lower = path.toLowerCase();
    const relevantPath = lower.includes("apple") || lower.includes("music") || lower.includes("siri") || lower.includes("listening");
    if (!relevantPath) {
      ignored++;
      continue;
    }
    const before = sink.signals.length;
    const isSearch = lower.includes("search") || lower.includes("siri");
    if (lower.endsWith(".csv")) {
      const { headers, rows } = parseCsv(entries[path]);
      const titleIdx = colIndex(headers, ["title", "track", "song", "name"]);
      const dateIdx = colIndex(headers, ["date", "time", "played"]);
      if (titleIdx === -1 || dateIdx === -1) {
        perFile.push({ file: path, entriesParsed: rows.length, signals: 0, error: "CSV headers didn't include recognizable title/date columns" });
        continue;
      }
      const added = { count: 0 };
      for (const row of rows) {
        if (pushTimed(sink, "apple", path, isSearch ? "search_query" : "video_view", row[titleIdx] ?? "", isSearch ? classifyDomain(row[titleIdx] ?? "") : "media/audio", row[dateIdx], added)) saw = true;
      }
      perFile.push({ file: path, entriesParsed: rows.length, signals: sink.signals.length - before });
    } else if (lower.endsWith(".json")) {
      let data: unknown;
      try {
        data = parseJson(entries[path]);
      } catch (err) {
        perFile.push({ file: path, entriesParsed: 0, signals: 0, error: `could not parse JSON (${err instanceof Error ? err.message : String(err)})` });
        continue;
      }
      const walked = walkEntries(data, {
        textKeys: ["title", "name", "text", "value", "track_name"],
        timeKeys: ["timestamp", "time", "date", "created_at", "played_at"],
      });
      const added = { count: 0 };
      for (const entry of walked) {
        const kind: SignalKind = isSearch ? "search_query" : "video_view";
        if (pushTimed(sink, "apple", path, kind, entry.text, kind === "video_view" ? "media/audio" : classifyDomain(entry.text), entry.timeRaw, added)) saw = true;
      }
      perFile.push({ file: path, entriesParsed: walked.length, signals: sink.signals.length - before });
    } else {
      ignored++;
    }
  }

  return buildGenericResult(sink.signals, perFile, saw ? ["Listening/search history"] : [], ["Listening/search history"], sink.truncated, ignored);
}

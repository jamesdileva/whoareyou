import type { Signal } from "../signals";

/**
 * Shared normalization primitives for all source adapters (Sprint 3):
 * tolerant JSON-shape helpers, timestamp coarsening, domain buckets,
 * text caps, and the cross-source dedupe key.
 */

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

export function asNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** Takeout/DYI JSON is usually an array, sometimes wrapped in an object. */
export function asArray(data: unknown): unknown[] {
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

export interface CoarseTime {
  ts_bucket: string; // "YYYY-MM" (UTC)
  hour_bucket: number; // 0-23 (UTC)
}

export function coarsenTime(iso: string | undefined): CoarseTime | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return coarsenEpochMs(date.getTime());
}

export function coarsenEpochMs(ms: number): CoarseTime {
  const date = new Date(ms);
  return {
    ts_bucket: `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`,
    hour_bucket: date.getUTCHours(),
  };
}

/**
 * Accepts the timestamp dialects providers actually emit:
 * ISO strings (Google), epoch seconds float (Meta DYI), epoch ms, numeric strings.
 */
export function coarsenTimestampValue(value: unknown): CoarseTime | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return coarsenEpochMs(value < 1e11 ? value * 1000 : value);
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^\d+(\.\d+)?$/.test(trimmed)) {
      const n = Number(trimmed);
      return coarsenEpochMs(n < 1e11 ? n * 1000 : n);
    }
    return coarsenTime(trimmed);
  }
  return null;
}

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

/** Long free-text bodies (comments/posts) are capped before they can travel. */
export const MAX_SIGNAL_TEXT_CHARS = 500;

export function truncateText(text: string): string {
  return text.length > MAX_SIGNAL_TEXT_CHARS ? text.slice(0, MAX_SIGNAL_TEXT_CHARS) : text;
}

/** Cross-source dedupe key (architecture.md §5): same act, same coarse time. */
export function signalKey(s: Signal): string {
  return `${s.kind}|${s.text.trim().toLowerCase()}|${s.ts_bucket}|${s.hour_bucket}|${s.place}`;
}

/* --- Phase 2 Sprint 12: shared generic-adapter plumbing --- */

export interface FileCoverage {
  file: string;
  entriesParsed: number;
  signals: number;
  error?: string;
}

export interface GenericParseResult {
  signals: Signal[];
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

export function buildGenericResult(
  signals: Signal[],
  perFile: FileCoverage[],
  foundLabels: string[],
  allLabels: string[],
  truncatedFiles: string[],
  ignoredFiles: number,
  adInterests: string[] = [],
): GenericParseResult {
  const months = signals.map((s) => s.ts_bucket).sort();
  return {
    signals,
    adInterests,
    coverage: {
      filesFound: foundLabels,
      filesMissing: allLabels.filter((l) => !foundLabels.includes(l)),
      perFile,
      dateFrom: months[0] ?? null,
      dateTo: months[months.length - 1] ?? null,
      truncatedFiles,
      ignoredFiles,
    },
  };
}

export interface WalkedEntry {
  text: string;
  timeRaw: unknown;
  record: Record<string, unknown>;
}

/**
 * Tolerant timed-entry walker over parsed JSON of unknown shape:
 * records carrying a text-ish key + optional time-ish key become entries.
 */
export function walkEntries(
  node: unknown,
  opts: { textKeys: string[]; timeKeys: string[]; collectBareStrings?: boolean },
  depth = 0,
  out: WalkedEntry[] = [],
): WalkedEntry[] {
  if (depth > 12) return out;
  if (typeof node === "string") {
    if (opts.collectBareStrings) out.push({ text: node, timeRaw: undefined, record: {} });
    return out;
  }
  if (Array.isArray(node)) {
    for (const child of node) walkEntries(child, opts, depth + 1, out);
    return out;
  }
  if (!isRecord(node)) return out;

  let text: string | undefined;
  for (const key of opts.textKeys) {
    text = asString(node[key]);
    if (text) break;
  }
  if (text) {
    let timeRaw: unknown;
    for (const key of opts.timeKeys) {
      if (node[key] !== undefined) {
        timeRaw = node[key];
        break;
      }
    }
    out.push({ text, timeRaw, record: node });
    return out;
  }
  for (const value of Object.values(node)) walkEntries(value, opts, depth + 1, out);
  return out;
}

/** X/Twitter archives wrap JSON as `window.YTD.<name>.part0 = [...]`. */
export function stripJsAssignmentWrapper(text: string): string {
  const eq = text.indexOf("=");
  const trimmed = text.trim();
  if (trimmed.startsWith("window.") && eq > 0) return trimmed.slice(eq + 1).trim();
  return text;
}

import type { Signal } from "./signals";
import { signalKey, truncateText } from "./adapters/shared";
import type { GoogleParseResult } from "./adapters/google";
import type { MetaParseResult } from "./adapters/meta";
import type { GenericParseResult } from "./adapters/shared";

/** Full result of a combined worker parse (google/meta may be null). */
export interface CombinedParseResult {
  google: GoogleParseResult | null;
  meta: MetaParseResult | null;
  /** Phase-2 extra sources keyed by source id (tiktok, x, spotify, …). */
  extra: Partial<Record<string, GenericParseResult>>;
  merged: MergeResult;
}

/**
 * Cross-source normalization (Sprint 3): merges per-source signal lists
 * into one coherent stream — the canonical pipeline input from here on.
 * Also produces an identity-match *suggestion* (heuristic, deliberately
 * weak) which the UI presents as user-overridable, never as fact.
 */

export interface IdentitySuggestion {
  likelySame: boolean;
  reasons: string[];
}

export interface MergeResult {
  signals: Signal[];
  duplicatesRemoved: number;
  filteredEmpty: number;
  bySource: Record<string, number>;
  identitySuggestion: IdentitySuggestion;
}

export interface NamedStream {
  source: string;
  signals: Signal[];
}

function suggestIdentity(streams: NamedStream[]): IdentitySuggestion {
  const reasons: string[] = [];
  const nonEmpty = streams.filter((s) => s.signals.length > 0);
  if (streams.length < 2 || nonEmpty.length < 2) {
    return { likelySame: false, reasons: ["Need non-empty signals from at least two sources to compare."] };
  }

  const monthSets = nonEmpty.map((s) => new Set(s.signals.map((x) => x.ts_bucket)));
  const sharedMonths = [...monthSets[0]].filter((m) => monthSets.every((set) => set.has(m)));
  for (const stream of nonEmpty) {
    reasons.push(
      `${stream.source}: ${stream.signals.length} signals, ${monthSets[nonEmpty.indexOf(stream)].size} active month(s)`,
    );
  }
  reasons.push(`Overlapping active months: ${sharedMonths.length}`);

  const placeSets = nonEmpty.map(
    (s) => new Set(s.signals.map((x) => x.place).filter((p) => p.length > 0)),
  );
  const sharedPlaces = [...placeSets[0]].filter((p) => placeSets.every((set) => set.has(p)));
  if (sharedPlaces.length > 0) {
    reasons.push(`Shared coarse places: ${sharedPlaces.slice(0, 3).join(", ")}`);
  }

  const likelySame = sharedPlaces.length >= 1 || sharedMonths.length >= 3;
  reasons.push(
    likelySame
      ? "Suggestion: probably the same person — you can override this below."
      : "Suggestion: not obviously the same person — you can override this below.",
  );
  return { likelySame, reasons };
}

export function mergeSignalStreams(streams: NamedStream[]): MergeResult {
  const seen = new Set<string>();
  const signals: Signal[] = [];
  const bySource: Record<string, number> = {};
  let duplicatesRemoved = 0;
  let filteredEmpty = 0;

  for (const stream of streams) {
    for (const signal of stream.signals) {
      const text = truncateText(signal.text.trim());
      if (!text && signal.kind !== "location_ping") {
        filteredEmpty++;
        continue;
      }
      const normalized: Signal = { ...signal, text };
      const key = signalKey(normalized);
      if (seen.has(key)) {
        duplicatesRemoved++;
        continue;
      }
      seen.add(key);
      signals.push(normalized);
      bySource[normalized.source] = (bySource[normalized.source] ?? 0) + 1;
    }
  }

  signals.sort(
    (a, b) =>
      a.ts_bucket.localeCompare(b.ts_bucket) ||
      a.hour_bucket - b.hour_bucket ||
      a.source.localeCompare(b.source),
  );

  return {
    signals,
    duplicatesRemoved,
    filteredEmpty,
    bySource,
    identitySuggestion: suggestIdentity(streams),
  };
}

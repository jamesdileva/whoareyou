import type { Signal } from "../signals";

/**
 * Feature summarization over the canonical signal stream — the first
 * (non-LLM) stage of the pipeline. Demo Mode uses it today; real parsers
 * feed it from Sprint 2 onward.
 */

export interface SignalStats {
  total: number;
  byKind: [string, number][];
  topDomains: [string, number][];
  topTexts: [string, number][];
  topPlaces: [string, number][];
  hourHistogram: number[]; // index = hour 0-23
  monthFrom: string | null;
  monthTo: string | null;
}

function countTop(values: string[], limit: number): [string, number][] {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit);
}

export function summarizeSignals(signals: Signal[]): SignalStats {
  const byKind = countTop(
    signals.map((s) => s.kind),
    6,
  );
  const topDomains = countTop(
    signals.map((s) => s.domain),
    6,
  );
  const topTexts = countTop(
    signals.map((s) => s.text),
    8,
  );
  const topPlaces = countTop(
    signals.map((s) => s.place),
    5,
  );

  const hourHistogram = Array.from({ length: 24 }, () => 0);
  for (const s of signals) {
    if (s.hour_bucket >= 0 && s.hour_bucket < 24) hourHistogram[s.hour_bucket]++;
  }

  const months = signals.map((s) => s.ts_bucket).sort();
  return {
    total: signals.length,
    byKind,
    topDomains,
    topTexts,
    topPlaces,
    hourHistogram,
    monthFrom: months[0] ?? null,
    monthTo: months[months.length - 1] ?? null,
  };
}

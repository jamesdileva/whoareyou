/**
 * Canonical normalized signal schema (architecture.md §5, v1).
 * Everything a parser emits — and everything Demo Mode generates —
 * conforms to this shape. Coarsened by design: month + hour buckets,
 * city-level places, no precise timestamps or coordinates.
 */

export type SignalKind =
  | "search_query"
  | "video_view"
  | "ad_click"
  | "topic_view"
  | "location_ping"
  | "interaction";

export interface Signal {
  v: 1;
  source: string;
  kind: SignalKind;
  text: string;
  domain: string;
  ts_bucket: string; // "YYYY-MM"
  hour_bucket: number; // 0-23
  place: string; // city/region level only
  weight: number;
}

import { kvGet, kvPut } from "../storage/db";
import { flattenClaims, type PersonaProfile } from "./inference/schema";
import type { ReportData } from "./report/export";

/**
 * Report snapshots for the timeline (Phase 2): every distinct report the
 * user generates is kept locally (IndexedDB) so mirrors can be compared
 * over time. Deduped by a fingerprint of the profile's claims — re-running
 * the same inference/demo preview doesn't spam the timeline.
 * Nothing here ever leaves the device.
 */

export interface ReportSnapshot {
  id: string;
  createdAt: string; // ISO
  sourceLabel: string;
  profile: PersonaProfile;
  meta: ReportData["meta"];
}

export interface SnapshotStore {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
}

export function kvSnapshotStore(): SnapshotStore {
  return {
    async get(key) {
      return kvGet<unknown>(key);
    },
    async set(key, value) {
      await kvPut(key, value);
    },
  };
}

const INDEX_KEY = "snapshots:index";
const recordKey = (id: string) => `snapshot:${id}`;

export function snapshotFingerprint(report: ReportData): string {
  const claims = [...flattenClaims(report.profile).entries()]
    .map(([k, v]) => `${k}=${v}`)
    .join("|");
  const anomalies = report.profile.anomalies.map((a) => a.text).join("|");
  const text = `${report.profile.summary}\n${claims}\n${anomalies}`;
  let hash = 5381;
  for (let i = 0; i < text.length; i++) {
    hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

async function loadIndex(store: SnapshotStore): Promise<string[]> {
  const raw = await store.get(INDEX_KEY);
  if (!Array.isArray(raw)) return [];
  return raw.filter((v): v is string => typeof v === "string");
}

function isSnapshot(value: unknown): value is ReportSnapshot {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as ReportSnapshot).id === "string" &&
    typeof (value as ReportSnapshot).createdAt === "string" &&
    typeof (value as ReportSnapshot).profile === "object"
  );
}

export interface SaveResult {
  snapshot: ReportSnapshot;
  created: boolean;
}

export async function saveSnapshot(
  report: ReportData,
  opts: { now?: Date; store?: SnapshotStore } = {},
): Promise<SaveResult> {
  const store = opts.store ?? kvSnapshotStore();
  const id = snapshotFingerprint(report);
  const index = await loadIndex(store);

  const existingRaw = index.includes(id) ? await store.get(recordKey(id)) : undefined;
  if (existingRaw !== undefined && isSnapshot(existingRaw)) {
    return { snapshot: existingRaw, created: false };
  }

  const snapshot: ReportSnapshot = {
    id,
    createdAt: report.meta.generatedAt ?? (opts.now ?? new Date()).toISOString(),
    sourceLabel: report.meta.sourceLabel,
    profile: report.profile,
    meta: report.meta,
  };
  await store.set(recordKey(id), snapshot);
  await store.set(INDEX_KEY, [...index.filter((x) => x !== id), id]);
  return { snapshot, created: true };
}

export async function listSnapshots(
  opts: { store?: SnapshotStore } = {},
): Promise<ReportSnapshot[]> {
  const store = opts.store ?? kvSnapshotStore();
  const index = await loadIndex(store);
  const snapshots: ReportSnapshot[] = [];
  for (const id of index) {
    const raw = await store.get(recordKey(id));
    if (isSnapshot(raw)) snapshots.push(raw);
  }
  snapshots.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return snapshots;
}

export async function deleteSnapshot(
  id: string,
  opts: { store?: SnapshotStore } = {},
): Promise<void> {
  const store = opts.store ?? kvSnapshotStore();
  const index = await loadIndex(store);
  await store.set(recordKey(id), undefined);
  await store.set(
    INDEX_KEY,
    index.filter((x) => x !== id),
  );
}

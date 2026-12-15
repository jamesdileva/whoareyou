import { kvGet, kvPut } from "../../storage/db";
import type { InferenceRunResult } from "./pipeline";

/** Result cache keyed by payload fingerprint + provider/model + prompt version. */

export interface InferenceCacheStore {
  get(key: string): Promise<InferenceRunResult | undefined>;
  set(key: string, value: InferenceRunResult): Promise<void>;
}

export function cacheKeyFor(parts: { payloadId: string; providerId: string; modelId: string; promptVersion: string }): string {
  return `inference:${parts.payloadId}:${parts.providerId}:${parts.modelId}:${parts.promptVersion}`;
}

/** In-memory store (tests, ephemeral use). */
export function memoryCacheStore(): InferenceCacheStore {
  const map = new Map<string, InferenceRunResult>();
  return {
    async get(key) {
      return map.get(key);
    },
    async set(key, value) {
      map.set(key, value);
    },
  };
}

/** IndexedDB-backed store (opt-in persistence, same rules as wizard state). */
export function kvCacheStore(): InferenceCacheStore {
  return {
    async get(key) {
      return kvGet<InferenceRunResult>(key);
    },
    async set(key, value) {
      await kvPut(key, value);
    },
  };
}

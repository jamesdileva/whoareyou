import { assertGatePassed, type SanitizedPayload } from "../gate";
import { extractJson } from "./json";
import type { LlmProvider } from "./providers";
import {
  PROMPT_VERSION,
  stage1Messages,
  stage2Messages,
  stage3Messages,
  type Stage1Result,
  type Stage2Result,
} from "./prompts";
import {
  flattenClaims,
  sanitizeProfile,
  validateProfile,
  type PersonaProfile,
} from "./schema";
import { cacheKeyFor, type InferenceCacheStore } from "./cache";
import { isRecord, asString } from "../adapters/shared";

/**
 * 3-stage inference pipeline (Sprint 5): domain synthesis → cross-domain
 * mapping → ad-broker simulation. The privacy gate is asserted FIRST —
 * before cache lookup and before any provider contact.
 */

export class InferenceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InferenceError";
  }
}

export interface InferenceRunResult {
  profile: PersonaProfile;
  droppedClaims: string[];
  providerId: string;
  providerLabel: string;
  modelId: string;
  promptVersion: string;
  payloadId: string;
  generatedAt: string;
  blockCount: number;
  fromCache: boolean;
}

export interface InferenceRequest {
  payload: SanitizedPayload;
  confirmationId: string;
  mode: "local" | "cloud";
  model: string;
  baseUrl?: string;
  apiKey?: string;
}

export interface RunInferenceOpts {
  provider: LlmProvider;
  payload: SanitizedPayload;
  confirmationId: string;
  adInterests?: string[];
  coverageSummary?: string;
  cache?: InferenceCacheStore;
}

async function completeJson<T>(
  provider: LlmProvider,
  system: string,
  user: string,
  parse: (raw: unknown) => T,
  stageLabel: string,
): Promise<T> {
  let lastError: Error | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const repairSuffix =
      attempt === 0
        ? ""
        : `\n\nYour previous output was invalid (${lastError?.message ?? "parse error"}). Return ONLY valid JSON matching the requested shape this time.`;
    try {
      const raw = await provider.complete({ system, user: user + repairSuffix });
      return parse(extractJson(raw));
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      // Provider/network errors are not JSON problems — don't retry blindly.
      if (err instanceof Error && err.name === "ProviderError") throw err;
    }
  }
  throw new InferenceError(`${stageLabel} failed after repair retry: ${lastError?.message ?? "unknown error"}`);
}

function parseStage1(raw: unknown, domain: string): Stage1Result {
  if (!isRecord(raw)) throw new Error("stage1: expected object");
  const strArr = (v: unknown): string[] =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  return {
    domain: asString(raw.domain) ?? domain,
    themes: strArr(raw.themes),
    evidence: strArr(raw.evidence),
    summary: asString(raw.summary) ?? "",
  };
}

function parseStage2(raw: unknown): Stage2Result {
  if (!isRecord(raw)) throw new Error("stage2: expected object");
  const strArr = (v: unknown): string[] =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  return {
    overlaps: strArr(raw.overlaps),
    contradictions: strArr(raw.contradictions),
    summary: asString(raw.summary) ?? "",
  };
}

export async function runInference(opts: RunInferenceOpts): Promise<InferenceRunResult> {
  // 🔒 Structural gate — before cache, before provider, no exceptions.
  assertGatePassed(opts.payload, opts.confirmationId);

  const key = cacheKeyFor({
    payloadId: opts.payload.id,
    providerId: opts.provider.id,
    modelId: opts.provider.modelId,
    promptVersion: PROMPT_VERSION,
  });
  if (opts.cache) {
    const cached = await opts.cache.get(key);
    if (cached) return { ...cached, fromCache: true };
  }

  const stage1: Stage1Result[] = [];
  for (const block of opts.payload.blocks) {
    const msg = stage1Messages(block);
    stage1.push(await completeJson(opts.provider, msg.system, msg.user, (raw) => parseStage1(raw, block.domain), `stage1(${block.domain})`));
  }

  const msg2 = stage2Messages(stage1);
  const stage2 = await completeJson(opts.provider, msg2.system, msg2.user, parseStage2, "stage2");

  const msg3 = stage3Messages({
    stage1,
    stage2,
    adInterests: opts.adInterests ?? [],
    coverageSummary: opts.coverageSummary ?? "sanitized summaries (see blocks)",
  });
  const rawProfile = await completeJson(
    opts.provider,
    msg3.system,
    msg3.user,
    (raw) => {
      const { profile, issues } = validateProfile(raw);
      if (!profile) throw new Error(`stage3 invalid profile: ${issues.join("; ")}`);
      return profile;
    },
    "stage3",
  );

  const { profile, droppedClaims } = sanitizeProfile(rawProfile);
  const result: InferenceRunResult = {
    profile,
    droppedClaims,
    providerId: opts.provider.id,
    providerLabel: opts.provider.label,
    modelId: opts.provider.modelId,
    promptVersion: PROMPT_VERSION,
    payloadId: opts.payload.id,
    generatedAt: new Date().toISOString(),
    blockCount: opts.payload.blocks.length,
    fromCache: false,
  };
  if (opts.cache) await opts.cache.set(key, result);
  return result;
}

/** Human-readable diff between two profiles (Sprint 5 stub for timeline). */
export function diffProfiles(prev: PersonaProfile, next: PersonaProfile): string[] {
  const a = flattenClaims(prev);
  const b = flattenClaims(next);
  const lines: string[] = [];
  for (const key of [...new Set([...a.keys(), ...b.keys()])].sort()) {
    const before = a.get(key);
    const after = b.get(key);
    if (before === after) continue;
    if (before === undefined) lines.push(`${key}: (new) ${after}`);
    else if (after === undefined) lines.push(`${key}: removed (was ${before})`);
    else lines.push(`${key}: ${before} → ${after}`);
  }
  if (prev.summary !== next.summary) lines.push("summary: changed");
  return lines;
}

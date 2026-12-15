import { describe, expect, it } from "vitest";
import { buildPayload } from "../gate";
import type { Signal } from "../signals";
import { memoryCacheStore } from "./cache";
import { buildDemoProfile } from "./demoProfile";
import { diffProfiles, runInference } from "./pipeline";
import type { LlmProvider } from "./providers";
import { sanitizeProfile, validateProfile } from "./schema";
import { generateDemoSignals } from "../demo/generate";

function sig(partial: Partial<Signal>): Signal {
  return {
    v: 1, source: "test", kind: "search_query", text: "plain", domain: "web",
    ts_bucket: "2026-01", hour_bucket: 9, place: "", weight: 1, ...partial,
  };
}

const profileJson = JSON.stringify({
  summary: "A technical creator persona.",
  demographics: {
    ageRange: null, incomeTier: null, education: null,
    occupation: { value: "Software developer", confidence: 0.7, evidence: ["godot ui anchors"], basis: "inferred" },
    household: { value: "Lives alone (invented)", confidence: 0.9, evidence: [], basis: "inferred" },
  },
  psychographics: {
    hobbies: { value: ["game dev"], confidence: 0.8, evidence: ["godot ui anchors"], basis: "inferred" },
    techSavviness: { value: "High", confidence: 0.85, evidence: ["godot ui anchors"], basis: "inferred" },
    mediaHabits: null,
  },
  commercial: {
    iabSegments: { value: ["Camping"], confidence: 0.95, evidence: ["Camping"], basis: "stated" },
    inMarket: null, valueTier: null,
  },
  anomalies: [],
});

/** Scripted mock provider: pops one queued reply per call, records calls. */
function scriptedProvider(replies: string[]): LlmProvider & { calls: number } {
  const queue = [...replies];
  const provider: LlmProvider & { calls: number } = {
    id: "mock",
    label: "Mock",
    modelId: "mock-model",
    calls: 0,
    async complete() {
      provider.calls++;
      const next = queue.shift();
      if (next === undefined) throw new Error("mock provider exhausted");
      return next;
    },
  };
  return provider;
}

const stage1 = (domain: string) =>
  JSON.stringify({ domain, themes: ["tech"], evidence: ["godot ui anchors"], summary: "s" });
const stage2 = JSON.stringify({ overlaps: ["tech everywhere"], contradictions: [], summary: "s2" });

describe("runInference", () => {
  const signals = [
    sig({ text: "godot ui anchors", domain: "technical/code" }),
    sig({ text: "trail shoes review", domain: "e-commerce", kind: "video_view" }),
  ];
  const payload = buildPayload(signals);

  it("refuses to run without preview confirmation (provider never called)", async () => {
    const provider = scriptedProvider([stage1("x"), stage2, profileJson]);
    await expect(
      runInference({ provider, payload, confirmationId: "wrong" }),
    ).rejects.toThrow(/not confirmed/);
    expect(provider.calls).toBe(0);
  });

  it("runs 3 stages, drops evidence-free claims, returns provenance", async () => {
    const provider = scriptedProvider([
      stage1("technical/code"),
      stage1("e-commerce"),
      stage2,
      profileJson,
    ]);
    const result = await runInference({
      provider,
      payload,
      confirmationId: payload.id,
      adInterests: ["Camping"],
    });
    expect(provider.calls).toBe(4); // 2 blocks + stage2 + stage3
    expect(result.profile.demographics.occupation?.value).toBe("Software developer");
    expect(result.profile.demographics.household).toBeNull(); // invented + no evidence
    expect(result.droppedClaims).toContain("demographics.household");
    expect(result.profile.commercial.iabSegments?.basis).toBe("stated");
    expect(result.promptVersion).toBe("persona-v1");
    expect(result.fromCache).toBe(false);
  });

  it("repairs invalid JSON once, then succeeds", async () => {
    const provider = scriptedProvider([
      "not json at all",
      stage1("technical/code"),
      stage1("e-commerce"),
      stage2,
      profileJson,
    ]);
    const result = await runInference({ provider, payload, confirmationId: payload.id });
    expect(provider.calls).toBe(5);
    expect(result.profile.summary).toContain("technical creator");
  });

  it("serves identical reruns from cache (after the gate check)", async () => {
    const cache = memoryCacheStore();
    const provider = scriptedProvider([stage1("technical/code"), stage1("e-commerce"), stage2, profileJson]);
    const first = await runInference({ provider, payload, confirmationId: payload.id, cache });
    const second = await runInference({ provider, payload, confirmationId: payload.id, cache });
    expect(first.fromCache).toBe(false);
    expect(second.fromCache).toBe(true);
    expect(provider.calls).toBe(4); // unchanged by second run
    // ...but the gate still applies to cached results:
    await expect(runInference({ provider, payload, confirmationId: "nope", cache })).rejects.toThrow(/not confirmed/);
  });
});

describe("diffProfiles", () => {
  it("reports changed/new/removed claims", () => {
    const base = validateProfile(JSON.parse(profileJson) as unknown).profile!;
    const modifiedJson = JSON.parse(profileJson) as Record<string, unknown>;
    const demo = modifiedJson.demographics as Record<string, unknown>;
    demo.occupation = { value: "Streamer", confidence: 0.6, evidence: ["stream"], basis: "inferred" };
    const modified = sanitizeProfile(validateProfile(modifiedJson).profile!).profile;
    const lines = diffProfiles(base, modified);
    expect(lines.some((l) => l.includes("occupation") && l.includes("Streamer"))).toBe(true);
    expect(diffProfiles(base, base)).toEqual([]);
  });
});

describe("buildDemoProfile (no-LLM preview)", () => {
  it("produces only evidence-backed claims for demo personas", () => {
    for (const personaId of ["indie-game-dev", "bargain-gamer", "night-owl-researcher"]) {
      const signals = generateDemoSignals(personaId, 42);
      const profile = buildDemoProfile(signals, ["Camping", "Technology"]);
      const { profile: clean, droppedClaims } = sanitizeProfile(profile);
      expect(droppedClaims).toEqual([]);
      expect(clean.summary).toMatch(/Rule-based preview/);
      expect(clean.commercial.iabSegments?.basis).toBe("stated");
    }
  });

  it("keeps unknown demographics null instead of inventing them", () => {
    const profile = buildDemoProfile(generateDemoSignals("bargain-gamer", 1));
    const { profile: clean } = sanitizeProfile(profile);
    expect(clean.demographics.ageRange).toBeNull();
    expect(clean.demographics.incomeTier).toBeNull();
  });
});

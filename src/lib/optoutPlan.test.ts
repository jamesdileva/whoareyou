import { describe, expect, it } from "vitest";
import { OPT_OUT_TARGETS } from "../config/optouts";
import { buildOptOutPlan, parseDone, serializeDone } from "./optoutPlan";
import type { PersonaProfile } from "./inference/schema";

const profile = {
  summary: "House-hunting for real estate and a mortgage pre-approval soon.",
  demographics: { ageRange: null, incomeTier: null, education: null, occupation: null, household: null },
  psychographics: { hobbies: null, techSavviness: null, mediaHabits: null },
  commercial: { iabSegments: null, inMarket: null, valueTier: null },
  anomalies: [],
} satisfies PersonaProfile;

describe("buildOptOutPlan", () => {
  it("puts platforms first", () => {
    const plan = buildOptOutPlan(profile);
    const platformIdx = plan.findIndex((p) => p.priority === "platform");
    const brokerIdx = plan.findIndex((p) => p.category === "data broker");
    expect(platformIdx).toBeGreaterThanOrEqual(0);
    expect(brokerIdx).toBeGreaterThan(platformIdx);
    expect(plan.filter((p) => p.priority === "platform")).toHaveLength(3);
  });

  it("boosts brokers whose tags match the profile", () => {
    const plan = buildOptOutPlan(profile);
    const lexisnexis = plan.find((p) => p.id === "lexisnexis")!;
    expect(lexisnexis.priority).toBe("relevant"); // real-estate / mortgage tags
    const whitepages = plan.find((p) => p.id === "whitepages")!;
    // address tag: summary has no "address"... mortgage/real-estate match only LexisNexis/TransUnion
    expect(whitepages.priority).toBe("standard");
  });

  it("with no profile, still returns platforms + standards (no crashes)", () => {
    const plan = buildOptOutPlan(null);
    expect(plan.length).toBe(OPT_OUT_TARGETS.length);
    expect(plan.some((p) => p.priority === "relevant")).toBe(false);
  });
});

describe("optout config + done-state codec", () => {
  it("has unique ids and https URLs", () => {
    const ids = OPT_OUT_TARGETS.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of OPT_OUT_TARGETS) expect(t.url.startsWith("https://")).toBe(true);
  });

  it("round-trips done state and tolerates corruption", () => {
    const done = new Set(["google-ads", "acxiom"]);
    expect(parseDone(serializeDone(done))).toEqual(done);
    expect(parseDone(null).size).toBe(0);
    expect(parseDone("not json{").size).toBe(0);
    expect(parseDone('{"a":1}').size).toBe(0);
    expect(parseDone('["ok", 42, null]').has("ok")).toBe(true);
  });
});

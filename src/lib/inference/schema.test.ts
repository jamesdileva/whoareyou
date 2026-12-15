import { describe, expect, it } from "vitest";
import { extractJson } from "./json";
import { sanitizeProfile, validateProfile, flattenClaims } from "./schema";

describe("extractJson", () => {
  it("parses bare JSON", () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
  });
  it("strips markdown fences and surrounding prose", () => {
    expect(extractJson("Here you go:\n```json\n{\"a\": 2}\n```\nThanks!")).toEqual({ a: 2 });
    expect(extractJson('prefix {"a": 3} suffix')).toEqual({ a: 3 });
  });
  it("throws on no JSON", () => {
    expect(() => extractJson("no json here")).toThrow(/No JSON/);
  });
});

const rawProfile = {
  summary: "test summary",
  demographics: {
    ageRange: { value: "25-34", confidence: 0.6, evidence: ["some search"], basis: "inferred" },
    incomeTier: null,
    education: { value: "unknown degree", confidence: 2, evidence: ["x"], basis: "inferred" },
    occupation: { value: "Developer", confidence: 0.8, evidence: [], basis: "inferred" }, // no evidence -> dropped at sanitize
    household: "not a claim object",
  },
  psychographics: {
    hobbies: { value: ["games", ""], confidence: 0.7, evidence: ["played game"], basis: "inferred" },
    techSavviness: { value: "High", confidence: 0.9, evidence: ["godot tutorial"], basis: "inferred" },
    mediaHabits: null,
  },
  commercial: {
    iabSegments: { value: ["Technology"], confidence: 0.95, evidence: ["Technology"], basis: "stated" },
    inMarket: null,
    valueTier: null,
  },
  anomalies: [
    { text: "surprising thing", evidence: ["trigger item"] },
    { text: "evidence-free anomaly", evidence: [] },
  ],
};

describe("validateProfile + sanitizeProfile", () => {
  it("validates, clamps confidence, and issues are recorded", () => {
    const { profile, issues } = validateProfile(rawProfile);
    expect(profile).not.toBeNull();
    expect(profile!.demographics.education?.confidence).toBe(1);
    expect(profile!.demographics.household).toBeNull();
    expect(issues.join(" ")).toMatch(/household/);
  });

  it("drops evidence-free claims and anomalies, keeping evidenced ones", () => {
    const { profile } = validateProfile(rawProfile);
    const { profile: clean, droppedClaims } = sanitizeProfile(profile!);
    expect(clean.demographics.occupation).toBeNull();
    expect(droppedClaims).toContain("demographics.occupation");
    expect(clean.demographics.ageRange?.value).toBe("25-34");
    expect(clean.psychographics.hobbies?.value).toEqual(["games"]);
    expect(clean.anomalies).toHaveLength(1);
  });

  it("returns null profile for non-objects", () => {
    expect(validateProfile("nope").profile).toBeNull();
    expect(validateProfile([1, 2]).profile).toBeNull();
  });

  it("flattens claims for diffing", () => {
    const { profile } = validateProfile(rawProfile);
    const flat = flattenClaims(sanitizeProfile(profile!).profile);
    expect(flat.get("demographics.ageRange")).toBe("25-34");
    expect(flat.has("demographics.occupation")).toBe(false);
  });
});

import { isRecord, asString } from "../adapters/shared";

/**
 * Persona profile schema v1 (architecture.md §7 + appendix).
 * Every attribute is a Claim carrying confidence + evidence + basis.
 * Claims without evidence are dropped by sanitizeProfile() — the main
 * anti-hallucination control.
 */

export type ClaimBasis = "inferred" | "stated";

export interface Claim<T> {
  value: T;
  confidence: number; // 0..1
  evidence: string[];
  basis: ClaimBasis;
}

export interface PersonaProfile {
  summary: string;
  demographics: {
    ageRange: Claim<string> | null;
    incomeTier: Claim<string> | null;
    education: Claim<string> | null;
    occupation: Claim<string> | null;
    household: Claim<string> | null;
  };
  psychographics: {
    hobbies: Claim<string[]> | null;
    techSavviness: Claim<string> | null;
    mediaHabits: Claim<string> | null;
  };
  commercial: {
    iabSegments: Claim<string[]> | null;
    inMarket: Claim<string[]> | null;
    valueTier: Claim<string> | null;
  };
  anomalies: { text: string; evidence: string[] }[];
}

type ClaimPath =
  | "demographics.ageRange" | "demographics.incomeTier" | "demographics.education"
  | "demographics.occupation" | "demographics.household"
  | "psychographics.hobbies" | "psychographics.techSavviness" | "psychographics.mediaHabits"
  | "commercial.iabSegments" | "commercial.inMarket" | "commercial.valueTier";

const STRING_CLAIMS: ClaimPath[] = [
  "demographics.ageRange", "demographics.incomeTier", "demographics.education",
  "demographics.occupation", "demographics.household",
  "psychographics.techSavviness", "psychographics.mediaHabits",
  "commercial.valueTier",
];
const ARRAY_CLAIMS: ClaimPath[] = ["psychographics.hobbies", "commercial.iabSegments", "commercial.inMarket"];

function getPath(record: Record<string, unknown>, path: ClaimPath): unknown {
  const [section, key] = path.split(".");
  const sectionValue = record[section];
  return isRecord(sectionValue) ? sectionValue[key] : undefined;
}

function parseClaim(raw: unknown, expectArray: boolean, path: string, issues: string[]): Claim<string> | Claim<string[]> | null {
  if (raw === null || raw === undefined) return null;
  if (!isRecord(raw)) {
    issues.push(`${path}: expected object claim, got ${typeof raw} — dropped`);
    return null;
  }
  const confidenceRaw = raw.confidence;
  const confidence =
    typeof confidenceRaw === "number" && Number.isFinite(confidenceRaw)
      ? Math.min(1, Math.max(0, confidenceRaw))
      : 0;
  if (confidenceRaw !== undefined && confidenceRaw !== confidence) {
    issues.push(`${path}: confidence clamped to ${confidence}`);
  }
  const evidence = Array.isArray(raw.evidence)
    ? raw.evidence.filter((e): e is string => typeof e === "string" && e.trim().length > 0)
    : [];
  const basis: ClaimBasis = raw.basis === "stated" ? "stated" : "inferred";

  if (expectArray) {
    const value = Array.isArray(raw.value)
      ? raw.value.filter((v): v is string => typeof v === "string" && v.trim().length > 0)
      : [];
    if (value.length === 0) {
      issues.push(`${path}: empty array value — dropped`);
      return null;
    }
    return { value, confidence, evidence, basis };
  }
  const value = asString(raw.value) ?? "";
  if (!value) {
    issues.push(`${path}: empty value — dropped`);
    return null;
  }
  return { value, confidence, evidence, basis };
}

export interface ValidateResult {
  profile: PersonaProfile | null;
  issues: string[];
}

export function validateProfile(input: unknown): ValidateResult {
  const issues: string[] = [];
  if (!isRecord(input)) {
    return { profile: null, issues: ["profile: expected JSON object"] };
  }
  const claims = new Map<ClaimPath, Claim<string> | Claim<string[]> | null>();
  for (const path of STRING_CLAIMS) {
    claims.set(path, parseClaim(getPath(input, path), false, path, issues) as Claim<string> | null);
  }
  for (const path of ARRAY_CLAIMS) {
    claims.set(path, parseClaim(getPath(input, path), true, path, issues) as Claim<string[]> | null);
  }

  const anomaliesRaw = Array.isArray(input.anomalies) ? input.anomalies : [];
  const anomalies = anomaliesRaw
    .filter(isRecord)
    .map((a) => ({
      text: asString(a.text) ?? "",
      evidence: Array.isArray(a.evidence)
        ? a.evidence.filter((e): e is string => typeof e === "string" && e.trim().length > 0)
        : [],
    }))
    .filter((a) => a.text.length > 0);

  return {
    profile: {
      summary: asString(input.summary) ?? "",
      demographics: {
        ageRange: claims.get("demographics.ageRange") as Claim<string> | null,
        incomeTier: claims.get("demographics.incomeTier") as Claim<string> | null,
        education: claims.get("demographics.education") as Claim<string> | null,
        occupation: claims.get("demographics.occupation") as Claim<string> | null,
        household: claims.get("demographics.household") as Claim<string> | null,
      },
      psychographics: {
        hobbies: claims.get("psychographics.hobbies") as Claim<string[]> | null,
        techSavviness: claims.get("psychographics.techSavviness") as Claim<string> | null,
        mediaHabits: claims.get("psychographics.mediaHabits") as Claim<string> | null,
      },
      commercial: {
        iabSegments: claims.get("commercial.iabSegments") as Claim<string[]> | null,
        inMarket: claims.get("commercial.inMarket") as Claim<string[]> | null,
        valueTier: claims.get("commercial.valueTier") as Claim<string> | null,
      },
      anomalies,
    },
    issues,
  };
}

export interface SanitizeResult {
  profile: PersonaProfile;
  droppedClaims: string[];
}

/** Drops every claim without evidence (inferred or stated) — no exceptions. */
export function sanitizeProfile(profile: PersonaProfile): SanitizeResult {
  const droppedClaims: string[] = [];
  const clean = <T,>(claim: Claim<T> | null, path: string): Claim<T> | null => {
    if (claim === null) return null;
    if (claim.evidence.length === 0) {
      droppedClaims.push(path);
      return null;
    }
    return claim;
  };
  const cleaned: PersonaProfile = {
    ...profile,
    demographics: {
      ageRange: clean(profile.demographics.ageRange, "demographics.ageRange"),
      incomeTier: clean(profile.demographics.incomeTier, "demographics.incomeTier"),
      education: clean(profile.demographics.education, "demographics.education"),
      occupation: clean(profile.demographics.occupation, "demographics.occupation"),
      household: clean(profile.demographics.household, "demographics.household"),
    },
    psychographics: {
      hobbies: clean(profile.psychographics.hobbies, "psychographics.hobbies"),
      techSavviness: clean(profile.psychographics.techSavviness, "psychographics.techSavviness"),
      mediaHabits: clean(profile.psychographics.mediaHabits, "psychographics.mediaHabits"),
    },
    commercial: {
      iabSegments: clean(profile.commercial.iabSegments, "commercial.iabSegments"),
      inMarket: clean(profile.commercial.inMarket, "commercial.inMarket"),
      valueTier: clean(profile.commercial.valueTier, "commercial.valueTier"),
    },
    anomalies: profile.anomalies.filter((a) => {
      if (a.evidence.length === 0) {
        droppedClaims.push("anomalies");
        return false;
      }
      return true;
    }),
  };
  return { profile: cleaned, droppedClaims };
}

/** Flatten claims to "path → display value" pairs for diffing/display. */
export function flattenClaims(profile: PersonaProfile): Map<string, string> {
  const out = new Map<string, string>();
  const sections: [string, Record<string, Claim<unknown> | null>][] = [
    ["demographics", profile.demographics],
    ["psychographics", profile.psychographics],
    ["commercial", profile.commercial],
  ];
  for (const [section, claims] of sections) {
    for (const [key, claim] of Object.entries(claims)) {
      if (!claim) continue;
      const value = Array.isArray(claim.value) ? claim.value.join(", ") : String(claim.value);
      out.set(`${section}.${key}`, value);
    }
  }
  return out;
}

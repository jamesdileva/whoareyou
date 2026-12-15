import type { PersonaProfile } from "../inference/schema";
import { generateDemoSignals, DEMO_PERSONAS } from "../demo/generate";
import { buildDemoProfile } from "../inference/demoProfile";
import { sanitizeProfile } from "../inference/schema";

/**
 * Sprint 7 evaluation harness.
 *
 * Scores a PersonaProfile against ground-truth traits for synthetic
 * personas whose generating pools are known (architecture.md §9).
 * The harness is profile-source-agnostic: the same traits can score
 * rule-based demo profiles today and live LLM profiles later
 * (live runs are env-gated — see live-ollama.test.ts; ~5 min/persona).
 *
 * Metrics over POSITIVE traits only (absent-traits are true-negative
 * checks, reported in rows but excluded from denominators):
 *   precision = passed positives / predicted positives
 *   recall    = passed positives / expected positives
 */

export type TraitKind = "present" | "absent" | "contains" | "includesAny" | "peakHourNear" | "stated";

export interface EvalTrait {
  id: string;
  kind: TraitKind;
  /** e.g. "psychographics.techSavviness" */
  path: string;
  /** for contains */
  expected?: string;
  /** for includesAny (case-insensitive substring match, any) */
  anyOf?: string[];
  /** for peakHourNear: inclusive hour ranges */
  hours?: [number, number][];
}

export interface TraitRow {
  traitId: string;
  kind: TraitKind;
  predicted: boolean;
  pass: boolean;
  actual: string | null;
}

export interface PersonaEval {
  personaId: string;
  seed: number;
  rows: TraitRow[];
  passed: number;
  total: number;
  precision: number;
  recall: number;
}

export interface EvalReport {
  perPersona: PersonaEval[];
  precision: number;
  recall: number;
  passed: number;
  total: number;
}

type AnyClaim = { value: unknown; basis: string } | null;

function getClaim(profile: PersonaProfile, path: string): AnyClaim {
  const [section, key] = path.split(".");
  const record = (profile as unknown as Record<string, Record<string, AnyClaim>>)[section];
  return record?.[key] ?? null;
}

function valueText(claim: AnyClaim): string | null {
  if (claim === null) return null;
  return Array.isArray(claim.value) ? claim.value.join(", ") : String(claim.value);
}

function parsePeakHour(text: string | null): number | null {
  if (text === null) return null;
  const m = /around\s+(\d{1,2}):/.exec(text);
  return m ? Number(m[1]) : null;
}

export function evaluateTrait(profile: PersonaProfile, trait: EvalTrait): TraitRow {
  const claim = getClaim(profile, trait.path);
  const actual = valueText(claim);
  let predicted = claim !== null;
  let pass = false;

  switch (trait.kind) {
    case "present":
      pass = claim !== null;
      break;
    case "absent":
      predicted = false;
      pass = claim === null;
      break;
    case "contains":
      predicted = actual !== null;
      pass =
        actual !== null &&
        trait.expected !== undefined &&
        actual.toLowerCase().includes(trait.expected.toLowerCase());
      break;
    case "includesAny": {
      predicted = actual !== null;
      const haystack = actual?.toLowerCase() ?? "";
      pass = (trait.anyOf ?? []).some((needle) => haystack.includes(needle.toLowerCase()));
      break;
    }
    case "peakHourNear": {
      const hour = parsePeakHour(actual);
      predicted = hour !== null;
      pass =
        hour !== null &&
        (trait.hours ?? []).some(([lo, hi]) => hour >= lo && hour <= hi);
      break;
    }
    case "stated":
      predicted = claim !== null;
      pass = claim !== null && claim.basis === "stated";
      break;
  }
  return { traitId: trait.id, kind: trait.kind, predicted, pass, actual };
}

export function scoreProfile(
  profile: PersonaProfile,
  personaId: string,
  seed: number,
  traits: EvalTrait[],
): PersonaEval {
  const rows = traits.map((t) => evaluateTrait(profile, t));
  const positives = rows.filter((r) => r.kind !== "absent");
  const passedPositives = positives.filter((r) => r.pass).length;
  const predictedPositives = positives.filter((r) => r.predicted).length;
  return {
    personaId,
    seed,
    rows,
    passed: rows.filter((r) => r.pass).length,
    total: rows.length,
    precision: predictedPositives > 0 ? passedPositives / predictedPositives : 0,
    recall: positives.length > 0 ? passedPositives / positives.length : 0,
  };
}

/** Ground truth per demo persona: what the generating pools SHOULD imply. */
export const GROUND_TRUTH: Record<string, EvalTrait[]> = {
  "indie-game-dev": [
    { id: "tech-present", kind: "present", path: "psychographics.techSavviness" },
    { id: "occupation-present", kind: "present", path: "demographics.occupation" },
    { id: "hobbies-tech", kind: "includesAny", path: "psychographics.hobbies", anyOf: ["godot", "blender", "3d", "ollama", "game"] },
    { id: "peak-night", kind: "peakHourNear", path: "psychographics.mediaHabits", hours: [[22, 23], [0, 1]] },
    { id: "segments-stated", kind: "stated", path: "commercial.iabSegments" },
    { id: "inmarket-present", kind: "present", path: "commercial.inMarket" },
  ],
  "bargain-gamer": [
    { id: "tech-absent", kind: "absent", path: "psychographics.techSavviness" },
    { id: "occupation-absent", kind: "absent", path: "demographics.occupation" },
    { id: "inmarket-present", kind: "present", path: "commercial.inMarket" },
    { id: "hobbies-deals", kind: "includesAny", path: "psychographics.hobbies", anyOf: ["gpu", "keyboard", "steam", "roguelike", "battlestation"] },
    { id: "peak-evening", kind: "peakHourNear", path: "psychographics.mediaHabits", hours: [[20, 22]] },
    { id: "segments-stated", kind: "stated", path: "commercial.iabSegments" },
  ],
  "night-owl-researcher": [
    { id: "peak-night-owl", kind: "peakHourNear", path: "psychographics.mediaHabits", hours: [[1, 3]] },
    { id: "hobbies-research", kind: "includesAny", path: "psychographics.hobbies", anyOf: ["cartography", "japanese", "tea", "library", "history"] },
    { id: "tech-absent", kind: "absent", path: "psychographics.techSavviness" },
    { id: "inmarket-absent", kind: "absent", path: "commercial.inMarket" },
    { id: "education-absent", kind: "absent", path: "demographics.education" },
    { id: "segments-stated", kind: "stated", path: "commercial.iabSegments" },
  ],
};

export function runEval(
  seeds: number[] = [42, 7, 99],
  profileFor: (personaId: string, seed: number) => PersonaProfile = (personaId, seed) => {
    const signals = generateDemoSignals(personaId, seed);
    const persona = DEMO_PERSONAS.find((p) => p.id === personaId);
    const adInterests = persona?.topics.map((t) => t.text) ?? [];
    return sanitizeProfile(buildDemoProfile(signals, adInterests)).profile;
  },
): EvalReport {
  const perPersona: PersonaEval[] = [];
  for (const [personaId, traits] of Object.entries(GROUND_TRUTH)) {
    for (const seed of seeds) {
      perPersona.push(scoreProfile(profileFor(personaId, seed), personaId, seed, traits));
    }
  }
  let passedPositives = 0;
  let predictedPositives = 0;
  let expectedPositives = 0;
  let passed = 0;
  let total = 0;
  for (const evalResult of perPersona) {
    passed += evalResult.passed;
    total += evalResult.total;
    for (const row of evalResult.rows) {
      if (row.kind === "absent") continue;
      expectedPositives++;
      if (row.predicted) predictedPositives++;
      if (row.pass) passedPositives++;
    }
  }
  return {
    perPersona,
    passed,
    total,
    precision: predictedPositives > 0 ? passedPositives / predictedPositives : 0,
    recall: expectedPositives > 0 ? passedPositives / expectedPositives : 0,
  };
}

export function formatEvalReport(report: EvalReport): string {
  const lines: string[] = [];
  for (const p of report.perPersona) {
    lines.push(`${p.personaId} seed=${p.seed}: ${p.passed}/${p.total} traits (P=${p.precision.toFixed(2)} R=${p.recall.toFixed(2)})`);
    for (const row of p.rows) {
      if (!row.pass) lines.push(`  FAIL ${row.traitId} (${row.kind}) actual=${row.actual ?? "null"}`);
    }
  }
  lines.push(
    `AGGREGATE: ${report.passed}/${report.total} traits · precision=${report.precision.toFixed(3)} recall=${report.recall.toFixed(3)}`,
  );
  return lines.join("\n");
}

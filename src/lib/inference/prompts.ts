import type { PayloadBlock } from "../gate";

/**
 * Versioned prompt set (single home — architecture.md §7).
 * The model AUDITS what an ad platform would infer; it must evidence
 * every claim from the sanitized input or omit the claim entirely.
 * Seed: roughdraft.md §4 system prompt, reframed + structured here.
 */

export const PROMPT_VERSION = "persona-v1";

const JSON_RULES =
  "Return ONLY a single JSON object. No markdown fences, no commentary outside JSON.";

export function stage1Messages(block: PayloadBlock): { system: string; user: string } {
  return {
    system: `You are an algorithmic auditor analyzing ONE sanitized, coarsened slice of a person's exported activity (domain: "${block.domain}"). Extract themes an advertising platform would infer. ${JSON_RULES}`,
    user: [
      `Domain: ${block.domain}`,
      "Input lines are sanitized activity items: `- [YYYY-MM HHh] (kind) text`. Identifiers were already redacted; do not guess identities.",
      "",
      block.text,
      "",
      'Respond with JSON: {"domain": string, "themes": string[], "evidence": string[], "summary": string}',
      "evidence: copy the exact item texts that support your themes. If the slice says little, say so in summary and keep themes short.",
    ].join("\n"),
  };
}

export interface Stage1Result {
  domain: string;
  themes: string[];
  evidence: string[];
  summary: string;
}

export interface Stage2Result {
  overlaps: string[];
  contradictions: string[];
  summary: string;
}

export function stage2Messages(stage1: Stage1Result[]): { system: string; user: string } {
  return {
    system: `You fuse per-domain summaries of one person's sanitized activity into cross-domain patterns. ${JSON_RULES}`,
    user: [
      "Per-domain summaries:",
      JSON.stringify(stage1, null, 2),
      "",
      'Respond with JSON: {"overlaps": string[], "contradictions": string[], "summary": string}',
      "overlaps: patterns appearing across domains. contradictions: where domains disagree (e.g. stated profile vs behavior).",
    ].join("\n"),
  };
}

const PROFILE_SCHEMA_HINT = `{
  "summary": string,
  "demographics": {"ageRange": Claim|null, "incomeTier": Claim|null, "education": Claim|null, "occupation": Claim|null, "household": Claim|null},
  "psychographics": {"hobbies": ClaimArr|null, "techSavviness": Claim|null, "mediaHabits": Claim|null},
  "commercial": {"iabSegments": ClaimArr|null, "inMarket": ClaimArr|null, "valueTier": Claim|null},
  "anomalies": [{"text": string, "evidence": string[]}]
}
Claim = {"value": string, "confidence": number 0..1, "evidence": string[], "basis": "inferred"|"stated"}
ClaimArr = same but "value" is string[].`;

export function stage3Messages(input: {
  stage1: Stage1Result[];
  stage2: Stage2Result;
  adInterests: string[];
  coverageSummary: string;
}): { system: string; user: string } {
  return {
    system: [
      "You are an expert algorithmic auditor and programmatic advertising profiler.",
      "Your task: construct the digital persona commercial platforms would derive from this sanitized activity — as an AUDIT of inferences, never as facts about the person.",
      "Rules:",
      "- Every claim MUST carry evidence: exact item texts from the input summaries.",
      "- If evidence is insufficient for an attribute, set it to null. Never invent demographics.",
      "- Distinguish basis: 'stated' = directly asserted in profile/advertiser data; 'inferred' = deduced from behavior.",
      "- confidence reflects evidence strength (few items = low confidence).",
      `- ${PROFILE_SCHEMA_HINT}`,
      `- ${JSON_RULES}`,
    ].join("\n"),
    user: [
      `Coverage: ${input.coverageSummary}`,
      "",
      "Advertiser-stated interests (platform assertions, basis=stated):",
      JSON.stringify(input.adInterests.slice(0, 200)),
      "",
      "Cross-domain synthesis:",
      JSON.stringify(input.stage2, null, 2),
      "",
      "Per-domain summaries (with evidence):",
      JSON.stringify(input.stage1, null, 2),
      "",
      "Now produce the persona profile JSON. Include IAB-style segments under commercial.iabSegments and surprising/misleading inferences under anomalies.",
    ].join("\n"),
  };
}

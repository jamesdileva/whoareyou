import { describe, expect, it } from "vitest";
import { deriveTier, profileToMarkdown, shareCardSvg, type ReportData } from "./export";
import type { PersonaProfile } from "../inference/schema";

/** Fictional profile with seeded PII in summary/evidence to prove redaction. */
const profile: PersonaProfile = {
  summary: "Contact ada@example.com or 555-010-2030 about SECRET_EVIDENCE_ONLYITEM technical creator interests and local AI tools and gaming.",
  demographics: {
    ageRange: { value: "25-34", confidence: 0.6, evidence: ["seeded search"], basis: "inferred" },
    incomeTier: null, education: null,
    occupation: { value: "Software developer", confidence: 0.8, evidence: ["godot tutorial search"], basis: "inferred" },
    household: null,
  },
  psychographics: {
    hobbies: { value: ["game dev", "3d modeling"], confidence: 0.75, evidence: ["godot tutorial search"], basis: "inferred" },
    techSavviness: { value: "High", confidence: 0.9, evidence: ["ollama model comparison"], basis: "inferred" },
    mediaHabits: null,
  },
  commercial: {
    iabSegments: { value: ["Technology", "Gaming", "Camping"], confidence: 0.95, evidence: ["advertiser list"], basis: "stated" },
    inMarket: { value: ["Workstation hardware"], confidence: 0.5, evidence: ["gpu price search"], basis: "inferred" },
    valueTier: { value: "High value", confidence: 0.7, evidence: ["gpu price search"], basis: "inferred" },
  },
  anomalies: [{ text: "Flagged in-market for real estate", evidence: ["SECRET_EVIDENCE_ONLYITEM"] }],
};

const report: ReportData = {
  profile,
  meta: {
    sourceLabel: "Analyze tab (mock)",
    providerLabel: "Local (Ollama)",
    modelId: "llama3.1:8b",
    promptVersion: "persona-v1",
    generatedAt: "2026-12-14T00:00:00.000Z",
    droppedClaims: ["demographics.household"],
    coverageSummary: "Google 2024-01→2026-11",
  },
};

describe("deriveTier", () => {
  it("prefers the model's value-tier claim", () => {
    expect(deriveTier(profile).label).toBe("High value");
  });
  it("falls back to segment count, then emerging", () => {
    const noTier: PersonaProfile = {
      ...profile,
      commercial: { ...profile.commercial, valueTier: null },
    };
    expect(deriveTier(noTier).label).toMatch(/Multi-segment/);
    const bare: PersonaProfile = {
      ...profile,
      commercial: { iabSegments: null, inMarket: null, valueTier: null },
    };
    expect(deriveTier(bare).label).toBe("Emerging profile");
  });
});

describe("profileToMarkdown", () => {
  it("is a standalone report with evidence, confidence, basis, provenance", () => {
    const md = profileToMarkdown(report);
    expect(md).toContain("# Data Mirror — Persona Report");
    expect(md).toContain("High value");
    expect(md).toContain("Software developer (confidence 80%, inferred; evidence: godot tutorial search)");
    expect(md).toContain("insufficient evidence");
    expect(md).toContain("llama3.1:8b");
    expect(md).toContain("persona-v1");
    expect(md).toContain("demographics.household");
    expect(md).toContain("Flagged in-market for real estate");
  });

  it("collapses newlines in claim values so exports can't inject list items (Sprint 14)", () => {
    const evil: PersonaProfile = {
      ...profile,
      demographics: {
        ...profile.demographics,
        occupation: { value: "Dev\n- injected list item", confidence: 0.5, evidence: ["ev\n- also injected"], basis: "inferred" },
      },
    };
    const md = profileToMarkdown({ profile: evil, meta: report.meta });
    expect(md).not.toContain("\n- injected list item");
    expect(md).toContain("Dev - injected list item");
  });
});

describe("shareCardSvg — redacted by design", () => {
  it("contains no seeded PII and no evidence strings", () => {
    const svg = shareCardSvg(report);
    expect(svg).toContain("<svg");
    expect(svg).toContain("High value");
    expect(svg).toContain("Technology");
    for (const leaked of ["ada@example.com", "555-010-2030", "SECRET_EVIDENCE_ONLYITEM", "godot tutorial search", "25-34", "Software developer"]) {
      expect(svg).not.toContain(leaked);
    }
    expect(svg).toContain("[EMAIL]");
  });

  it("escapes XML metacharacters", () => {
    const evil: PersonaProfile = {
      ...profile,
      summary: 'a <script> & "quotes" summary with enough words to wrap onto multiple lines here',
    };
    const svg = shareCardSvg({ profile: evil, meta: report.meta });
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("&lt;script&gt;");
  });
});

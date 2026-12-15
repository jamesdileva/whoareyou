import type { Claim, PersonaProfile } from "../inference/schema";
import { scrubPii } from "../scrub";

/**
 * Report export formats (Sprint 6):
 * - Markdown: the full standalone report (user's own local download).
 * - Share-card SVG: deliberately redacted — top-line summary + tier +
 *   segment names only, scrubbed, NO evidence lists, NO demographics.
 *   Safe to post publicly; the full report is not.
 */

export interface ReportMeta {
  sourceLabel: string;
  generatedAt?: string;
  providerLabel?: string;
  modelId?: string;
  promptVersion?: string;
  droppedClaims?: string[];
  coverageSummary?: string;
}

export interface ReportData {
  profile: PersonaProfile;
  meta: ReportMeta;
}

export interface Tier {
  label: string;
  detail: string;
}

export function deriveTier(profile: PersonaProfile): Tier {
  const valueTier = profile.commercial.valueTier;
  if (valueTier) {
    return {
      label: valueTier.value,
      detail: `Advertiser value tier · ${Math.round(valueTier.confidence * 100)}% confidence (${valueTier.basis})`,
    };
  }
  const segments = profile.commercial.iabSegments?.value.length ?? 0;
  if (segments >= 3) {
    return {
      label: "Multi-segment advertiser profile",
      detail: `${segments} IAB segments assigned · ${profile.commercial.iabSegments?.basis} basis`,
    };
  }
  if (profile.commercial.inMarket && profile.commercial.inMarket.value.length > 0) {
    return {
      label: "In-market signals detected",
      detail: profile.commercial.inMarket.value.slice(0, 3).join(" · "),
    };
  }
  return { label: "Emerging profile", detail: "Limited advertiser-visible segmentation in this data" };
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function claimLine(label: string, claim: Claim<string> | Claim<string[]> | null): string {
  if (claim === null) return `- **${label}:** insufficient evidence`;
  const value = Array.isArray(claim.value) ? claim.value.join(", ") : claim.value;
  return `- **${label}:** ${oneLine(value)} (confidence ${Math.round(claim.confidence * 100)}%, ${claim.basis}; evidence: ${claim.evidence.map(oneLine).join(" · ")})`;
}

export function profileToMarkdown(report: ReportData): string {
  const { profile, meta } = report;
  const tier = deriveTier(profile);
  const lines: string[] = [
    "# Data Mirror — Persona Report",
    "",
    `**Advertiser tier:** ${tier.label} — ${tier.detail}`,
    "",
    `> ${profile.summary}`,
    "",
    "## Demographics (inferred unless labelled stated)",
    claimLine("Age range", profile.demographics.ageRange),
    claimLine("Income tier", profile.demographics.incomeTier),
    claimLine("Education", profile.demographics.education),
    claimLine("Occupation", profile.demographics.occupation),
    claimLine("Household", profile.demographics.household),
    "",
    "## Psychographics",
    claimLine("Hobbies", profile.psychographics.hobbies),
    claimLine("Tech savviness", profile.psychographics.techSavviness),
    claimLine("Media habits", profile.psychographics.mediaHabits),
    "",
    "## Commercial / IAB segments",
    claimLine("IAB segments", profile.commercial.iabSegments),
    claimLine("In-market now", profile.commercial.inMarket),
    claimLine("Value tier", profile.commercial.valueTier),
  ];
  if (profile.anomalies.length > 0) {
    lines.push("", "## Anomalies & surprising inferences");
    for (const a of profile.anomalies) {
      lines.push(`- ${oneLine(a.text)} (evidence: ${a.evidence.map(oneLine).join(" · ")})`);
    }
  }
  lines.push(
    "",
    "---",
    `Source: ${meta.sourceLabel}`,
    meta.coverageSummary ? `Coverage: ${meta.coverageSummary}` : "",
    meta.providerLabel ? `Provider: ${meta.providerLabel}` : "",
    meta.modelId ? `Model: ${meta.modelId}` : "",
    meta.promptVersion ? `Prompts: ${meta.promptVersion}` : "",
    meta.generatedAt ? `Generated: ${meta.generatedAt}` : "",
    meta.droppedClaims && meta.droppedClaims.length > 0
      ? `Dropped (no evidence): ${meta.droppedClaims.join(", ")}`
      : "",
    "",
    "_Inferred attributes are inferences, not facts. Every claim above carries its evidence._",
  );
  return lines.filter((l) => l !== "").join("\n") + "\n";
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function wrapText(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (lines.length >= maxLines) break;
    if ((current + " " + word).trim().length > maxChars && current) {
      lines.push(current);
      current = word;
    } else {
      current = current ? `${current} ${word}` : word;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

/** Redacted public share card (SVG). Scrubbed; no evidence, no demographics. */
export function shareCardSvg(report: ReportData): string {
  const { profile } = report;
  const tier = deriveTier(profile);
  const summary = scrubPii(profile.summary).slice(0, 400);
  const summaryLines = wrapText(summary, 78, 4);
  const segments = (profile.commercial.iabSegments?.value ?? [])
    .map((s) => scrubPii(s))
    .slice(0, 6);

  const segmentText = segments.length > 0 ? segments.join("  ·  ") : "—";
  const segmentLines = wrapText(segmentText, 90, 2);

  return [
    '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="Data Mirror share card">',
    '<rect width="1200" height="630" rx="24" fill="#0b1220"/>',
    '<rect x="24" y="24" width="1152" height="582" rx="18" fill="none" stroke="#fca311" stroke-width="3"/>',
    '<text x="64" y="96" font-family="system-ui, sans-serif" font-size="30" fill="#fca311" font-weight="700">DATA MIRROR</text>',
    '<text x="64" y="140" font-family="system-ui, sans-serif" font-size="20" fill="#9fb0c3">What advertisers think I am — from my own exports, analyzed locally</text>',
    `<text x="64" y="205" font-family="system-ui, sans-serif" font-size="44" font-weight="700" fill="#e8ecf3">${escapeXml(scrubPii(tier.label))}</text>`,
    ...summaryLines.map(
      (line, i) =>
        `<text x="64" y="${265 + i * 34}" font-family="system-ui, sans-serif" font-size="24" fill="#c9d4e5">${escapeXml(line)}</text>`,
    ),
    '<text x="64" y="470" font-family="system-ui, sans-serif" font-size="18" fill="#9fb0c3">Top advertiser segments</text>',
    ...segmentLines.map(
      (line, i) =>
        `<text x="64" y="${505 + i * 32}" font-family="system-ui, sans-serif" font-size="24" fill="#7cc4ff">${escapeXml(line)}</text>`,
    ),
    '<text x="64" y="580" font-family="system-ui, sans-serif" font-size="16" fill="#5b6b7f">Redacted share card · full evidence stays in the private report · analyzed on-device</text>',
    "</svg>",
  ].join("\n");
}

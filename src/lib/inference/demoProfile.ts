import type { Signal } from "../signals";
import { summarizeSignals } from "../demo/stats";
import type { Claim, PersonaProfile } from "./schema";

/**
 * Rule-based preview profile from signal statistics — no LLM involved.
 * Powers Demo Mode reports (and proves the schema/display path end-to-end).
 * Every claim cites real signal texts as evidence; demographics we cannot
 * know from activity alone are left null rather than invented.
 */
export function buildDemoProfile(signals: Signal[], adInterests: string[] = []): PersonaProfile {
  const stats = summarizeSignals(signals);
  const total = Math.max(1, stats.total);
  const domainCount = (d: string) => stats.topDomains.find(([name]) => name === d)?.[1] ?? 0;
  const topTextsIn = (domain: string, limit: number): string[] => {
    const counts = new Map<string, number>();
    for (const s of signals.filter((x) => x.domain === domain)) {
      counts.set(s.text, (counts.get(s.text) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([t]) => t);
  };

  const techShare = domainCount("technical/code") / total;
  const mediaShare = stats.byKind.find(([k]) => k === "video_view")?.[1] ?? 0;
  const peakHour = stats.hourHistogram.indexOf(Math.max(...stats.hourHistogram));

  const claimStr = (value: string, confidence: number, evidence: string[]): Claim<string> => ({
    value, confidence: Math.min(0.95, Math.max(0.05, confidence)), evidence, basis: "inferred",
  });

  const hobbiesTexts = stats.topTexts.slice(0, 3).map(([t]) => t);
  const commerceTexts = topTextsIn("e-commerce", 3);

  const anomalies: PersonaProfile["anomalies"] = [];
  if (stats.topPlaces.length >= 3) {
    anomalies.push({
      text: `Activity spans ${stats.topPlaces.length} coarse place areas — platforms often misread travel/commute signals as relocation intent.`,
      evidence: stats.topPlaces.map(([p]) => p),
    });
  }

  return {
    summary: `Rule-based preview from ${stats.total} synthetic signals (${stats.monthFrom ?? "?"} → ${stats.monthTo ?? "?"}). Strongest domains: ${stats.topDomains.slice(0, 3).map(([d, n]) => `${d} (${n})`).join(", ")}. This is a no-LLM demonstration of the report format — the Sprint 5 pipeline produces the real narrative.`,
    demographics: {
      ageRange: null,
      incomeTier: null,
      education: null,
      occupation:
        techShare >= 0.2
          ? claimStr("Likely technical / creator work", 0.5 + techShare, topTextsIn("technical/code", 3).length ? topTextsIn("technical/code", 3) : hobbiesTexts)
          : null,
      household: null,
    },
    psychographics: {
      hobbies: hobbiesTexts.length
        ? { value: hobbiesTexts, confidence: 0.7, evidence: hobbiesTexts, basis: "inferred" }
        : null,
      techSavviness:
        techShare > 0
          ? claimStr(
              techShare >= 0.25 ? "High technical engagement" : "Moderate technical engagement",
              0.4 + techShare,
              topTextsIn("technical/code", 3).length ? topTextsIn("technical/code", 3) : hobbiesTexts,
            )
          : null,
      mediaHabits:
        mediaShare > 0
          ? claimStr(
              `Most active around ${String(peakHour).padStart(2, "0")}:00 UTC; ${stats.byKind.find(([k]) => k === "video_view")?.[1] ?? 0} video views`,
              0.6,
              (() => {
                const videoTexts = stats.topTexts
                  .filter(([t]) => signals.some((s) => s.text === t && s.kind === "video_view"))
                  .slice(0, 3)
                  .map(([t]) => t);
                return videoTexts.length > 0 ? videoTexts : hobbiesTexts;
              })(),
            )
          : null,
    },
    commercial: {
      iabSegments:
        adInterests.length > 0
          ? { value: adInterests.slice(0, 8), confidence: 0.95, evidence: adInterests.slice(0, 8), basis: "stated" }
          : null,
      inMarket:
        commerceTexts.length > 0
          ? { value: commerceTexts, confidence: 0.55, evidence: commerceTexts, basis: "inferred" }
          : null,
      valueTier: null,
    },
    anomalies,
  };
}

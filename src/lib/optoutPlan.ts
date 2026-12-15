import { OPT_OUT_TARGETS, type OptOutTarget } from "../config/optouts";
import { flattenClaims, type PersonaProfile } from "./inference/schema";

/**
 * Opt-out plan builder (Phase 2 Sprint 9): platforms first, then brokers
 * whose relevance tags match this profile, then the rest. Done-state is
 * persisted locally by the UI (serialize/parse helpers here).
 */

export type PlanPriority = "platform" | "relevant" | "standard";

export interface PlanItem extends OptOutTarget {
  priority: PlanPriority;
  reason: string;
}

export function buildOptOutPlan(profile: PersonaProfile | null): PlanItem[] {
  const profileText = profile
    ? [profile.summary, ...flattenClaims(profile).values()].join(" ").toLowerCase()
    : "";

  const items: PlanItem[] = OPT_OUT_TARGETS.map((target) => {
    if (target.category === "platform") {
      return {
        ...target,
        priority: "platform",
        reason: "You have an account here — start with ad-personalization controls.",
      };
    }
    const matched = target.tags.filter((tag) => profileText.length > 0 && profileText.includes(tag));
    if (matched.length > 0) {
      return {
        ...target,
        priority: "relevant",
        reason: `Relevant to your profile (matched: ${matched.join(", ")}).`,
      };
    }
    return {
      ...target,
      priority: "standard",
      reason: "Standard broker/People-search suppression — do when ready.",
    };
  });

  const rank: Record<PlanPriority, number> = { platform: 0, relevant: 1, standard: 2 };
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => rank[a.item.priority] - rank[b.item.priority] || a.index - b.index)
    .map(({ item }) => item);
}

export function serializeDone(done: Set<string>): string {
  return JSON.stringify([...done]);
}

export function parseDone(raw: string | null): Set<string> {
  if (raw === null) return new Set();
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((v): v is string => typeof v === "string"));
    }
  } catch {
    // corrupt state -> empty (checklist must never crash the report)
  }
  return new Set();
}

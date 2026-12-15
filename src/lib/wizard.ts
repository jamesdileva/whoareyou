/** Wizard state machine (data-acquisition.md §4) + local persistence codec. */

export type WizardStep = "not-started" | "requested" | "waiting" | "downloaded" | "validated";

export interface WizardState {
  step: WizardStep;
  updatedAt: string | null;
}

export const INITIAL_WIZARD_STATE: WizardState = { step: "not-started", updatedAt: null };

const ORDER: WizardStep[] = ["not-started", "requested", "waiting", "downloaded", "validated"];

/** Button label for advancing from each step (null = terminal). */
export const ADVANCE_LABEL: Record<WizardStep, string | null> = {
  "not-started": "I submitted the request on the provider's site",
  requested: "Still waiting… mark as: download ready",
  waiting: "I've downloaded it — mark as downloaded",
  downloaded: "Validator looks good — mark validated",
  validated: null,
};

export function advanceWizard(state: WizardState, now: Date = new Date()): WizardState {
  const idx = ORDER.indexOf(state.step);
  const next = ORDER[Math.min(idx + 1, ORDER.length - 1)];
  return { step: next, updatedAt: now.toISOString() };
}

export function resetWizard(): WizardState {
  return { ...INITIAL_WIZARD_STATE };
}

export function serializeWizard(state: WizardState): string {
  return JSON.stringify(state);
}

export function deserializeWizard(raw: string | null): WizardState {
  if (raw === null) return { ...INITIAL_WIZARD_STATE };
  try {
    const parsed = JSON.parse(raw) as Partial<WizardState>;
    if (parsed.step && ORDER.includes(parsed.step)) {
      return {
        step: parsed.step,
        updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : null,
      };
    }
  } catch {
    // corrupted state falls through to initial — wizard must never crash the app
  }
  return { ...INITIAL_WIZARD_STATE };
}

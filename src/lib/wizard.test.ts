import { describe, expect, it } from "vitest";
import {
  advanceWizard,
  deserializeWizard,
  resetWizard,
  serializeWizard,
} from "./wizard";

describe("wizard state machine", () => {
  it("walks not-started → requested → waiting → downloaded → validated and sticks", () => {
    let state = resetWizard();
    expect(state.step).toBe("not-started");
    state = advanceWizard(state);
    expect(state.step).toBe("requested");
    state = advanceWizard(state);
    expect(state.step).toBe("waiting");
    state = advanceWizard(state);
    expect(state.step).toBe("downloaded");
    state = advanceWizard(state);
    expect(state.step).toBe("validated");
    state = advanceWizard(state);
    expect(state.step).toBe("validated");
  });

  it("round-trips through serialization", () => {
    const state = advanceWizard(resetWizard(), new Date("2026-01-01T00:00:00Z"));
    expect(deserializeWizard(serializeWizard(state))).toEqual(state);
  });

  it("falls back to initial state on null/corrupt/unknown data", () => {
    expect(deserializeWizard(null).step).toBe("not-started");
    expect(deserializeWizard("not json{").step).toBe("not-started");
    expect(deserializeWizard('{"step":"bogus"}').step).toBe("not-started");
  });
});

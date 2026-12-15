import { describe, expect, it } from "vitest";
import { DEMO_PERSONAS, generateDemoSignals } from "./generate";
import { summarizeSignals } from "./stats";

describe("demo persona generator", () => {
  it("is deterministic for the same persona + seed", () => {
    const a = generateDemoSignals("indie-game-dev", 42);
    const b = generateDemoSignals("indie-game-dev", 42);
    expect(a).toEqual(b);
    expect(a).toHaveLength(120);
  });

  it("different seeds produce different streams", () => {
    const a = generateDemoSignals("indie-game-dev", 42);
    const b = generateDemoSignals("indie-game-dev", 43);
    expect(a).not.toEqual(b);
  });

  it("every persona emits schema-valid, coarsened signals", () => {
    for (const persona of DEMO_PERSONAS) {
      const signals = generateDemoSignals(persona.id, 7, 60);
      for (const s of signals) {
        expect(s.v).toBe(1);
        expect(s.ts_bucket).toMatch(/^\d{4}-\d{2}$/);
        expect(s.hour_bucket).toBeGreaterThanOrEqual(0);
        expect(s.hour_bucket).toBeLessThanOrEqual(23);
        expect(s.place.length).toBeGreaterThan(0);
      }
    }
  });

  it("rejects unknown personas", () => {
    expect(() => generateDemoSignals("nope", 1)).toThrow(/Unknown demo persona/);
  });
});

describe("summarizeSignals", () => {
  it("totals add up and histogram covers 24 hours", () => {
    const signals = generateDemoSignals("bargain-gamer", 3, 90);
    const stats = summarizeSignals(signals);
    expect(stats.total).toBe(90);
    expect(stats.byKind.reduce((sum, [, n]) => sum + n, 0)).toBe(90);
    expect(stats.hourHistogram).toHaveLength(24);
    expect(stats.hourHistogram.reduce((sum, n) => sum + n, 0)).toBe(90);
    expect((stats.monthFrom ?? "") <= (stats.monthTo ?? "")).toBe(true);
  });

  it("handles an empty stream", () => {
    const stats = summarizeSignals([]);
    expect(stats.total).toBe(0);
    expect(stats.monthFrom).toBeNull();
  });
});

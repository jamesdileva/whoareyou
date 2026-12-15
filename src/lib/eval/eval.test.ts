import { describe, expect, it } from "vitest";
import { formatEvalReport, runEval } from "./harness";

/**
 * Sprint 7 eval: rule-based demo profiles vs ground-truth traits.
 * Run with `npm run eval` for the human-readable table.
 * Thresholds are floors set from observed behavior (see worklog) —
 * if demoProfile calibration changes, this test forces a conscious
 * re-baseline rather than silent drift.
 */
describe("evaluation harness (demo profiles vs ground truth)", () => {
  const report = runEval([42, 7, 99]);

  it("prints the eval table", () => {
    console.log("\n" + formatEvalReport(report) + "\n");
    expect(report.perPersona).toHaveLength(9); // 3 personas x 3 seeds
  });

  it("meets precision/recall floors", () => {
    expect(report.precision).toBeGreaterThanOrEqual(0.85);
    expect(report.recall).toBeGreaterThanOrEqual(0.8);
  });

  it("every persona-seed passes at least 4 of 6 traits", () => {
    for (const p of report.perPersona) {
      expect(p.passed, `${p.personaId} seed ${p.seed}`).toBeGreaterThanOrEqual(4);
    }
  });
});

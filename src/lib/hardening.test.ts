import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseGoogleTakeout } from "./adapters/google";

/** Sprint 7: performance caps + security regression scans. */
describe("large-fixture performance cap", () => {
  it("parses a 30k-entry MyActivity and truncates at the per-file cap", { timeout: 30_000 }, () => {
    const items = Array.from({ length: 30_000 }, (_, i) => ({
      title: `Searched for generated query ${i}`,
      time: "2026-01-15T08:00:00.000Z",
    }));
    const started = Date.now();
    const result = parseGoogleTakeout({
      "Takeout/MyActivity.json": JSON.stringify(items),
    });
    const elapsedMs = Date.now() - started;
    expect(result.signals.length).toBe(20_000); // documented per-file cap
    expect(result.coverage.truncatedFiles).toContain("MyActivity.json");
    expect(elapsedMs).toBeLessThan(10_000);
  });
});

describe("security regression scans", () => {
  it("no dangerouslySetInnerHTML anywhere in src (all rendering is escaped React)", () => {
    const srcDir = join(process.cwd(), "src");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full);
      }
    };
    walk(srcDir);
    expect(files.length).toBeGreaterThan(20);
    for (const file of files) {
      // This test file itself contains the forbidden string — skip it.
      if (file.endsWith("hardening.test.ts")) continue;
      expect(readFileSync(file, "utf8"), file).not.toContain("dangerouslySetInnerHTML");
    }
  });

  it("no analytics/tracking identifiers in src", () => {
    const srcDir = join(process.cwd(), "src");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith(".test.ts")) files.push(full);
      }
    };
    walk(srcDir);
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toMatch(/gtag\(|googletagmanager|mixpanel|segment\.com|plausible/i);
    }
  });
});

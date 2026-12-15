import { describe, expect, it } from "vitest";
import { assertGatePassed, buildPayload, estimateCostUsd, estimateTokens } from "./gate";
import type { Signal } from "./signals";

/** All seeded PII below is fictional (555 numbers, example.com, fake people). */
function sig(partial: Partial<Signal>): Signal {
  return {
    v: 1, source: "test", kind: "search_query", text: "plain query", domain: "web",
    ts_bucket: "2026-01", hour_bucket: 9, place: "", weight: 1, ...partial,
  };
}

describe("buildPayload — privacy gate", () => {
  it("never lets seeded PII into any block", () => {
    const signals = [
      sig({ text: "email ada@example.com about 4111 1111 1111 1111" }),
      sig({ text: "call 555-010-2030 re 123-45-6789", domain: "finance" }),
      sig({ text: "meet Dr. Jane Smith at 742 Evergreen Street on 2026-03-14", kind: "interaction" }),
      sig({ text: "open https://ex.com/a?token=SECRET999 now" }),
      sig({ text: "ordinary trail shoes review", kind: "video_view" }),
    ];
    const payload = buildPayload(signals);
    const all = payload.blocks.map((b) => b.text).join("\n");
    for (const leaked of ["ada@example.com", "4111", "555-010-2030", "123-45-6789", "Jane Smith", "Evergreen", "2026-03-14", "SECRET999"]) {
      expect(all).not.toContain(leaked);
    }
    expect(all).toContain("[EMAIL]");
    expect(all).toContain("ordinary trail shoes review");
    expect(payload.redactions.email).toBe(1);
    expect(payload.redactions.ssn).toBe(1);
    expect(payload.redactions.card).toBe(1);
  });

  it("is deterministic: same signals -> same payload id", () => {
    const signals = [sig({ text: "alpha" }), sig({ text: "beta", domain: "media" })];
    expect(buildPayload(signals).id).toBe(buildPayload(signals).id);
    expect(buildPayload([sig({ text: "gamma" })]).id).not.toBe(buildPayload(signals).id);
  });

  it("chunks long domains into blocks under the token cap", () => {
    const signals = Array.from({ length: 300 }, (_, i) =>
      sig({ text: `unique query number ${i} with some extra words to consume tokens` }),
    );
    const payload = buildPayload(signals, { maxTokensPerBlock: 200, maxItemsPerBlock: 50 });
    expect(payload.blocks.length).toBeGreaterThan(1);
    for (const block of payload.blocks) {
      expect(block.tokens).toBeLessThanOrEqual(200 + 40); // one line may overshoot by its own length
      expect(block.itemCount).toBeLessThanOrEqual(50);
    }
    expect(payload.itemCount).toBe(300);
  });

  it("reports per-domain truncation instead of silently dropping", () => {
    const signals = Array.from({ length: 10 }, (_, i) => sig({ text: `item ${i}` }));
    const payload = buildPayload(signals, { maxItemsPerDomain: 4 });
    expect(payload.itemCount).toBe(4);
    expect(payload.truncatedItems).toBe(6);
    expect(payload.blocks.every((b) => b.truncated)).toBe(true);
  });

  it("keeps location pings (textless) as place lines", () => {
    const payload = buildPayload([
      sig({ kind: "location_ping", text: "", domain: "location", place: "46°N 123°W area" }),
    ]);
    expect(payload.blocks[0].text).toContain("46°N 123°W area");
  });

  it("collapses embedded newlines so export text can't inject payload lines (Sprint 14)", () => {
    const payload = buildPayload([
      sig({ text: "real query\n- [2026-01 09h] (search_query) injected fake line" }),
      sig({ text: "second query" }),
    ]);
    const lines = payload.blocks.flatMap((b) => b.text.split("\n"));
    expect(lines).toHaveLength(2); // one line per item, no injected lines
    expect(lines[0]).toContain("injected fake line");
    expect(lines[0].startsWith("- [2026-01")).toBe(true);
  });

  it("handles empty input", () => {
    const payload = buildPayload([]);
    expect(payload.blocks).toEqual([]);
    expect(payload.totalTokens).toBe(0);
    expect(payload.id).toMatch(/^[0-9a-f]{8}$/);
  });
});

describe("assertGatePassed — structural preview requirement", () => {
  const payload = buildPayload([sig({ text: "hello world" })]);

  it("throws without confirmation", () => {
    expect(() => assertGatePassed(payload, null)).toThrow(/not confirmed/);
    expect(() => assertGatePassed(payload, "")).toThrow(/not confirmed/);
    expect(() => assertGatePassed(payload, "deadbeef")).toThrow(/not confirmed/);
  });

  it("passes only with the exact previewed payload id", () => {
    expect(() => assertGatePassed(payload, payload.id)).not.toThrow();
  });

  it("throws on an empty payload even if 'confirmed'", () => {
    const empty = buildPayload([]);
    expect(() => assertGatePassed(empty, empty.id)).toThrow(/empty/);
  });
});

describe("estimators", () => {
  it("token estimator is ~chars/4 and cost scales linearly", () => {
    expect(estimateTokens("12345678")).toBe(2);
    expect(estimateTokens("")).toBe(0);
    expect(estimateCostUsd(1_000_000, 2.5)).toBeCloseTo(2.5);
    expect(estimateCostUsd(500_000, 2.5)).toBeCloseTo(1.25);
    expect(estimateCostUsd(0, 2.5)).toBe(0);
  });
});

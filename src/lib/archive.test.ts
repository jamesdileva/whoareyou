import { describe, expect, it } from "vitest";
import { zipSync, strToU8 } from "fflate";
import {
  ArchiveCancelledError,
  isSafeEntryPath,
  unzipTextEntries,
} from "./archive";
import { parseGoogleTakeout } from "./adapters/google";

/** Sprint 7 hardening: nasty archives must fail safe, never crash/hang/leak paths. */
describe("isSafeEntryPath", () => {
  it("rejects traversal and absolute paths", () => {
    for (const bad of [
      "../evil.json",
      "a/../../evil.json",
      "..\\evil.json",
      "/etc/passwd.json",
      "\\windows\\evil.json",
      "C:\\evil.json",
      "C:/evil.json",
    ]) {
      expect(isSafeEntryPath(bad), bad).toBe(false);
    }
  });
  it("allows ordinary nested export paths", () => {
    expect(isSafeEntryPath("Takeout/My Activity/MyActivity.json")).toBe(true);
    expect(isSafeEntryPath("ads_and_businesses/ad_interests.json")).toBe(true);
  });
});

describe("unzipTextEntries hardening", () => {
  it("enforces the total decoded-size cap across entries", async () => {
    const chunk = strToU8(JSON.stringify({ items: "x".repeat(200) }));
    const zip = zipSync({ "a/one.json": chunk, "a/two.json": chunk, "a/three.json": chunk });
    const { entries, skipped } = await unzipTextEntries(zip, { maxTotalBytes: 250 });
    expect(entries.length).toBe(1);
    expect(skipped.some((s) => s.reason.includes("total decoded-size cap"))).toBe(true);
  });

  it("enforces the per-entry cap with a clear reason", async () => {
    const zip = zipSync({ "big.json": strToU8("y".repeat(5000)) });
    const { entries, skipped } = await unzipTextEntries(zip, { maxEntryBytes: 1024 });
    expect(entries).toEqual([]);
    expect(skipped[0].reason).toMatch(/decoded cap/);
  });

  it("honors cancellation instead of running to completion", async () => {
    const zip = zipSync({ "a.json": strToU8(JSON.stringify({ ok: true })) });
    await expect(
      unzipTextEntries(zip, { shouldCancel: () => true }),
    ).rejects.toBeInstanceOf(ArchiveCancelledError);
  });

  it("resolves (does not crash) on a truncated archive", async () => {
    const zip = zipSync({
      "Takeout/MyActivity.json": strToU8(JSON.stringify([{ title: "Searched for x", time: "2026-01-01T00:00:00.000Z" }])),
    });
    const truncated = zip.slice(0, Math.floor(zip.length / 2));
    const result = await unzipTextEntries(truncated);
    // Whatever survived must still be parseable-or-absent, never an exception.
    const parsed = parseGoogleTakeout(
      Object.fromEntries(result.entries.map((e) => [e.path, e.text])),
    );
    expect(parsed.coverage.filesFound.length + parsed.coverage.filesMissing.length).toBeGreaterThan(0);
  });

  it("skips zip-slip and binary entries end-to-end (regression)", async () => {
    const zip = zipSync({
      "../evil.json": strToU8("{}"),
      "Takeout/MyActivity.json": strToU8(
        JSON.stringify([{ title: "Searched for safe query", time: "2026-01-01T00:00:00.000Z" }]),
      ),
      "Takeout/blob.bin": new Uint8Array([0, 1, 2, 3]),
    });
    const { entries, skipped } = await unzipTextEntries(zip);
    expect(entries.map((e) => e.path)).toEqual(["Takeout/MyActivity.json"]);
    expect(skipped.map((s) => s.path).sort()).toEqual(["../evil.json", "Takeout/blob.bin"]);
  });
});

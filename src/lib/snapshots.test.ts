import { describe, expect, it } from "vitest";
import {
  deleteSnapshot,
  listSnapshots,
  saveSnapshot,
  snapshotFingerprint,
  type SnapshotStore,
} from "./snapshots";
import type { ReportData } from "./report/export";
import type { PersonaProfile } from "./inference/schema";

function memoryStore(): SnapshotStore {
  const map = new Map<string, unknown>();
  return {
    async get(key) {
      return map.get(key);
    },
    async set(key, value) {
      map.set(key, value);
    },
  };
}

function reportWith(occupation: string, generatedAt: string): ReportData {
  const profile: PersonaProfile = {
    summary: `summary ${occupation}`,
    demographics: {
      ageRange: null, incomeTier: null, education: null,
      occupation: { value: occupation, confidence: 0.7, evidence: ["evidence item"], basis: "inferred" },
      household: null,
    },
    psychographics: { hobbies: null, techSavviness: null, mediaHabits: null },
    commercial: { iabSegments: null, inMarket: null, valueTier: null },
    anomalies: [],
  };
  return { profile, meta: { sourceLabel: "test", generatedAt } };
}

describe("snapshots", () => {
  it("saves and lists in chronological order", async () => {
    const store = memoryStore();
    await saveSnapshot(reportWith("Developer", "2026-03-01T00:00:00.000Z"), { store });
    await saveSnapshot(reportWith("Streamer", "2026-01-01T00:00:00.000Z"), { store });
    const listed = await listSnapshots({ store });
    expect(listed).toHaveLength(2);
    expect(listed[0].profile.demographics.occupation?.value).toBe("Streamer"); // older first
    expect(listed[1].profile.demographics.occupation?.value).toBe("Developer");
  });

  it("dedupes identical profiles by fingerprint", async () => {
    const store = memoryStore();
    const first = await saveSnapshot(reportWith("Developer", "2026-01-01T00:00:00.000Z"), { store });
    const second = await saveSnapshot(reportWith("Developer", "2026-06-01T00:00:00.000Z"), { store });
    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.snapshot.id).toBe(first.snapshot.id);
    expect(await listSnapshots({ store })).toHaveLength(1);
  });

  it("fingerprints differ when claims differ", () => {
    expect(snapshotFingerprint(reportWith("Developer", "2026-01-01T00:00:00.000Z"))).not.toBe(
      snapshotFingerprint(reportWith("Streamer", "2026-01-01T00:00:00.000Z")),
    );
  });

  it("deletes a snapshot", async () => {
    const store = memoryStore();
    const { snapshot } = await saveSnapshot(reportWith("Developer", "2026-01-01T00:00:00.000Z"), { store });
    await deleteSnapshot(snapshot.id, { store });
    expect(await listSnapshots({ store })).toEqual([]);
  });

  it("tolerates a corrupt index", async () => {
    const store = memoryStore();
    await store.set("snapshots:index", { bogus: true });
    expect(await listSnapshots({ store })).toEqual([]);
  });
});

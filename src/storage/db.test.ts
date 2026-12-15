import { beforeEach, describe, expect, it, vi } from "vitest";
import { deleteAllLocalData, kvGet, kvPut } from "./db";

// Minimal localStorage stub (node test env has no DOM storage).
const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
  get length() {
    return store.size;
  },
  key: (i: number) => [...store.keys()][i] ?? null,
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
});

describe("kv store + deleteAllLocalData", () => {
  beforeEach(async () => {
    await deleteAllLocalData();
    store.clear();
  });

  it("round-trips a value", async () => {
    await kvPut("wizard-state", { step: "waiting" });
    await expect(kvGet("wizard-state")).resolves.toEqual({ step: "waiting" });
  });

  it("deleteAllLocalData wipes IndexedDB and our localStorage keys", async () => {
    await kvPut("secret-ish", 123);
    localStorage.setItem("data-mirror:wizard", "state");
    localStorage.setItem("unrelated-app:key", "keep-me");

    await deleteAllLocalData();

    await expect(kvGet("secret-ish")).resolves.toBeUndefined();
    expect(localStorage.getItem("data-mirror:wizard")).toBeNull();
    expect(localStorage.getItem("unrelated-app:key")).toBe("keep-me");
  });
});

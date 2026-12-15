import { beforeEach, describe, expect, it, vi } from "vitest";
import { deleteAllLocalData, kvGet, kvPut, lsGet, lsSet } from "./db";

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

// Sprint 14: storage-less environments (private mode/quota) must not throw.
describe("ls helpers with throwing localStorage", () => {
  it("lsGet returns null and lsSet no-ops when storage throws", () => {
    vi.stubGlobal("localStorage", {
      getItem() {
        throw new Error("denied");
      },
      setItem() {
        throw new Error("denied");
      },
      removeItem() {
        throw new Error("denied");
      },
      key() {
        return null;
      },
      length: 0,
    });
    expect(lsGet("theme")).toBeNull();
    expect(() => lsSet("theme", "light")).not.toThrow();
    vi.unstubAllGlobals();
  });
});

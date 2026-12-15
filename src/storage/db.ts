/**
 * Minimal IndexedDB key-value store (opt-in persistence, Sprint 0 scaffold).
 *
 * Privacy contract (privacy-security.md): nothing is stored by default.
 * Callers must only persist derived, coarsened data — never raw exports.
 * deleteAllLocalData() is the "Delete my data" button's backend.
 */

const DB_NAME = "data-mirror-db";
const DB_VERSION = 1;
const STORE = "kv";
const LOCAL_STORAGE_PREFIX = "data-mirror:";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function promisify<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function kvPut(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE, "readwrite");
  tx.objectStore(STORE).put(value, key);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function kvGet<T>(key: string): Promise<T | undefined> {
  const db = await openDb();
  const tx = db.transaction(STORE, "readonly");
  const result = await promisify(tx.objectStore(STORE).get(key) as IDBRequest<T | undefined>);
  db.close();
  return result;
}

/** Wipes every IndexedDB store in our database plus our localStorage keys. */
export async function deleteAllLocalData(): Promise<void> {
  const db = await openDb();
  const stores = Array.from(db.objectStoreNames);
  if (stores.length > 0) {
    const tx = db.transaction(stores, "readwrite");
    for (const name of stores) {
      tx.objectStore(name).clear();
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
  db.close();

  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key !== null && key.startsWith(LOCAL_STORAGE_PREFIX)) keys.push(key);
  }
  for (const key of keys) localStorage.removeItem(key);
}

/**
 * localStorage helpers namespaced to this app (wizard state etc.).
 * Sprint 14 audit: never throw when storage is unavailable (private
 * browsing, quota, disabled cookies) — degrade to no persistence.
 */
export function lsSet(key: string, value: string): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_PREFIX + key, value);
  } catch {
    // persistence is best-effort; in-memory app state still works
  }
}

export function lsGet(key: string): string | null {
  try {
    return localStorage.getItem(LOCAL_STORAGE_PREFIX + key);
  } catch {
    return null;
  }
}

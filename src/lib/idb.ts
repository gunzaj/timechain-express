// Tiny IndexedDB cache used for confirmed blocks and transactions.
// Every call fails softly: if IndexedDB is missing or blocked, the app keeps working in memory only.

const DB_NAME = 'timechain-express';
const STORE = 'cache';
const VERSION = 1;

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

export interface IdbEntry<T> {
  value: T;
  expiresAt: number; // 0 means never expires
}

export async function idbGetEntry<T>(key: string): Promise<IdbEntry<T> | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(key);
      req.onsuccess = () => {
        const entry = req.result as IdbEntry<T> | undefined;
        if (!entry) return resolve(null);
        if (entry.expiresAt > 0 && Date.now() > entry.expiresAt) {
          void idbDelete(key);
          return resolve(null);
        }
        resolve(entry);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function idbGet<T>(key: string): Promise<T | null> {
  const entry = await idbGetEntry<T>(key);
  return entry ? entry.value : null;
}

export async function idbSet<T>(key: string, value: T, expiresAt: number): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    // Keep the cache small: skip very large payloads.
    const rough = JSON.stringify(value).length;
    if (rough > 600_000) return;
  } catch {
    return;
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put({ value, expiresAt }, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function idbDelete(key: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(key);
  } catch {
    // ignore
  }
}

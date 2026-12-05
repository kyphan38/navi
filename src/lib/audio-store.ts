// Browser-only IndexedDB store for listen-back audio takes. Never rejects.

const DB_NAME = 'navi-prep-audio';
const DB_VERSION = 1;
const STORE_NAME = 'takes';

export type Take = {
  key: string;
  blob: Blob;
  mime: string;
  transcript: string;
  seconds: number;
  createdAt: number;
};

/** Build the IndexedDB key for one recorded turn. */
export function takeKey(attemptId: string, turn: number): string {
  return `${attemptId}:${turn}`;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Save or overwrite one take in IndexedDB. */
export async function saveTake(rec: Omit<Take, 'createdAt'> & { createdAt?: number }): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    const item: Take = { ...rec, createdAt: rec.createdAt ?? Date.now() };
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch (err) {
    console.warn('[audio-store]', err);
  } finally {
    db?.close();
  }
}

/** Load one take by key, or null if missing or unavailable. */
export async function getTake(key: string): Promise<Take | null> {
  if (typeof indexedDB === 'undefined') return null;
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    return await new Promise<Take | null>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as Take | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('[audio-store]', err);
    return null;
  } finally {
    db?.close();
  }
}

/** Delete takes older than `now - maxAgeMs` and return how many were removed. */
export async function pruneTakes(maxAgeMs: number, now: number): Promise<number> {
  if (typeof indexedDB === 'undefined') return 0;
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    const cutoff = now - maxAgeMs;
    return await new Promise<number>((resolve, reject) => {
      let deleted = 0;
      const tx = db!.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        const val = cursor.value as Take;
        if (val.createdAt < cutoff) {
          cursor.delete();
          deleted++;
        }
        cursor.continue();
      };
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => resolve(deleted);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch (err) {
    console.warn('[audio-store]', err);
    return 0;
  } finally {
    db?.close();
  }
}

/** Tiny IndexedDB wrapper for the Downloads shelf + search history. */
const DB_NAME = 'snaptrack';
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('downloads')) db.createObjectStore('downloads', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('history')) db.createObjectStore('history', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
  });
}

async function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const t = db.transaction(store, mode);
    const req = fn(t.objectStore(store));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
    t.oncomplete = () => db.close();
  });
}

export interface DownloadRecord {
  id: string;
  trackId: string;
  title: string;
  artist: string;
  filename: string;
  mime: string;
  sizeBytes: number;
  bitrateKbps: number;
  durationSec: number;
  blob: Blob;
  createdAt: number;
}

export const downloadsDb = {
  put: (rec: DownloadRecord) => tx('downloads', 'readwrite', (s) => s.put(rec) as IDBRequest<IDBValidKey>),
  get: (id: string) => tx<DownloadRecord | undefined>('downloads', 'readonly', (s) => s.get(id)),
  all: () => tx<DownloadRecord[]>('downloads', 'readonly', (s) => s.getAll()),
  delete: (id: string) => tx('downloads', 'readwrite', (s) => s.delete(id) as unknown as IDBRequest<undefined>),
};

export interface HistoryRecord {
  id: string;
  title: string;
  artist: string;
  at: number;
}

export const historyDb = {
  add: (rec: HistoryRecord) => tx('history', 'readwrite', (s) => s.put(rec) as IDBRequest<IDBValidKey>),
  all: () => tx<HistoryRecord[]>('history', 'readonly', (s) => s.getAll()),
  clear: () => tx('history', 'readwrite', (s) => s.clear() as unknown as IDBRequest<undefined>),
};

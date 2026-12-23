const IDB_PREFIX = 'sky1_bingo_db';
const IDB_VERSION = 3;

export const CARTELAS_STORE = 'cartelas';
export const HISTORY_STORE = 'history';
export const DAILY_LEDGER_STORE = 'daily_ledger';

export function openBingoDb(userId: string): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window) || !userId) {
    return Promise.resolve(null);
  }

  const safeId = userId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const dbName = `${IDB_PREFIX}_${safeId}`;

  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(dbName, IDB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(CARTELAS_STORE)) {
          db.createObjectStore(CARTELAS_STORE, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(HISTORY_STORE)) {
          db.createObjectStore(HISTORY_STORE, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(DAILY_LEDGER_STORE)) {
          db.createObjectStore(DAILY_LEDGER_STORE, { keyPath: 'dateKey' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

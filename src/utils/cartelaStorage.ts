import { CartelaCard } from '../types/bingo';
import { CARTELAS_STORE, openBingoDb } from './bingoDb';

export interface OperatorRequestAuth {
  userId: string;
  token: string | null;
  username?: string;
}

export interface CartelaHydrationResult {
  cartelas: CartelaCard[];
  synced: boolean;
  unauthorized: boolean;
}

export interface CartelaMutationResult {
  ok: boolean;
  syncedToServer: boolean;
  cartelas: CartelaCard[];
  unauthorized?: boolean;
  error?: string;
}

function safeUserPrefix(userId: string): string {
  return `sky1_u_${userId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
}

function cartelasKey(userId: string): string {
  return `${safeUserPrefix(userId)}_cartelas_v1`;
}

function pendingAddKey(userId: string): string {
  return `${safeUserPrefix(userId)}_pending_add_cartelas_v1`;
}

function pendingDeleteKey(userId: string): string {
  return `${safeUserPrefix(userId)}_pending_delete_cartelas_v1`;
}

function broadcastChannelName(userId: string): string {
  return `${safeUserPrefix(userId)}_cartela_sync`;
}

export function broadcastCartelasUpdated(userId: string, cartelas: CartelaCard[]): void {
  if (typeof window === 'undefined' || !('BroadcastChannel' in window) || !userId) return;
  try {
    const channel = new BroadcastChannel(broadcastChannelName(userId));
    channel.postMessage({ type: 'cartelas-updated', cartelas });
    channel.close();
  } catch {
    // Ignore BroadcastChannel errors
  }
}

export function subscribeCartelasBroadcast(
  userId: string,
  onUpdate: (cartelas: CartelaCard[]) => void
): () => void {
  if (typeof window === 'undefined' || !('BroadcastChannel' in window) || !userId) {
    return () => {};
  }
  try {
    const channel = new BroadcastChannel(broadcastChannelName(userId));
    channel.onmessage = (event) => {
      const payload = event.data as { type?: string; cartelas?: unknown } | null;
      if (payload?.type === 'cartelas-updated' && Array.isArray(payload.cartelas)) {
        onUpdate(payload.cartelas as CartelaCard[]);
      }
    };
    return () => {
      channel.close();
    };
  } catch {
    return () => {};
  }
}

function buildHeaders(token: string | null, includeJson = false): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (includeJson) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

function readIdSet(key: string): Set<string> {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((id): id is string => typeof id === 'string' && id.length > 0));
  } catch {
    return new Set();
  }
}

function writeIdSet(key: string, ids: Set<string>): void {
  try {
    if (ids.size === 0) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify(Array.from(ids)));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function readLocalCartelas(userId: string): CartelaCard[] {
  if (!userId) return [];
  try {
    const raw = window.localStorage.getItem(cartelasKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CartelaCard[]) : [];
  } catch {
    return [];
  }
}

export function writeLocalCartelas(userId: string, cartelas: CartelaCard[]): void {
  if (!userId) return;
  try {
    window.localStorage.setItem(cartelasKey(userId), JSON.stringify(cartelas));
  } catch {
    // Ignore storage quota errors
  }
}

async function readIndexedDbCartelas(userId: string): Promise<CartelaCard[]> {
  const db = await openBingoDb(userId);
  if (!db) return [];

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(CARTELAS_STORE, 'readonly');
      const store = tx.objectStore(CARTELAS_STORE);
      const req = store.getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? (req.result as CartelaCard[]) : []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

async function replaceIndexedDbCartelas(userId: string, cards: CartelaCard[]): Promise<void> {
  const db = await openBingoDb(userId);
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(CARTELAS_STORE, 'readwrite');
      const store = tx.objectStore(CARTELAS_STORE);
      store.clear();
      for (const card of cards) {
        store.put(card);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function putIndexedDbCartelas(userId: string, cards: CartelaCard[]): Promise<void> {
  if (cards.length === 0) return;
  const db = await openBingoDb(userId);
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(CARTELAS_STORE, 'readwrite');
      const store = tx.objectStore(CARTELAS_STORE);
      for (const card of cards) {
        store.put(card);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function deleteIndexedDbCartelas(userId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const db = await openBingoDb(userId);
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(CARTELAS_STORE, 'readwrite');
      const store = tx.objectStore(CARTELAS_STORE);
      for (const id of ids) {
        store.delete(id);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function mergeCartelaLists(excludedIds: Set<string>, ...lists: CartelaCard[][]): CartelaCard[] {
  const byNumber = new Map<number, CartelaCard>();
  const byId = new Set<string>();

  for (const list of lists) {
    for (const card of list) {
      if (!card || typeof card.cardNumber !== 'number' || !card.id) continue;
      if (excludedIds.has(card.id)) continue;
      if (!byNumber.has(card.cardNumber) && !byId.has(card.id)) {
        byNumber.set(card.cardNumber, card);
        byId.add(card.id);
      }
    }
  }

  return Array.from(byNumber.values()).sort((a, b) => a.cardNumber - b.cardNumber);
}

export async function hydrateCartelasFromAllSources(
  auth: OperatorRequestAuth
): Promise<CartelaHydrationResult> {
  const { userId, token } = auth;
  if (!userId) return { cartelas: [], synced: false, unauthorized: false };

  const localCards = readLocalCartelas(userId);
  const idbCards = await readIndexedDbCartelas(userId);
  const addKey = pendingAddKey(userId);
  const delKey = pendingDeleteKey(userId);
  const pendingAddIds = readIdSet(addKey);
  const pendingDeleteIds = readIdSet(delKey);

  // Flush any pending offline deletions for this user before fetching latest list
  if (pendingDeleteIds.size > 0) {
    for (const id of Array.from(pendingDeleteIds)) {
      try {
        const delRes = await fetch(`/api/cartelas/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: buildHeaders(token),
          credentials: 'include',
          cache: 'no-store',
        });
        if (delRes.ok) {
          pendingDeleteIds.delete(id);
        } else if (delRes.status === 401) {
          return {
            cartelas: mergeCartelaLists(pendingDeleteIds, idbCards, localCards),
            synced: false,
            unauthorized: true,
          };
        }
      } catch {
        // Keep in pendingDeleteIds until server is reachable
      }
    }
    writeIdSet(delKey, pendingDeleteIds);
  }

  let serverResponded = false;
  let unauthorized = false;
  let serverInitialized = false;
  let serverCards: CartelaCard[] = [];
  let deletedIds: string[] = [];

  try {
    const res = await fetch('/api/cartelas', {
      headers: buildHeaders(token),
      credentials: 'include',
      cache: 'no-store',
    });
    if (res.status === 401) {
      unauthorized = true;
    } else if (res.ok) {
      serverResponded = true;
      const data = (await res.json()) as {
        cartelas?: CartelaCard[];
        deletedIds?: string[];
        initialized?: boolean;
      };
      if (Array.isArray(data.cartelas)) {
        serverCards = data.cartelas;
      }
      if (Array.isArray(data.deletedIds)) {
        deletedIds = data.deletedIds;
      }
      serverInitialized = Boolean(
        data.initialized || serverCards.length > 0 || deletedIds.length > 0
      );
    }
  } catch {
    // Keep client storage if server is temporarily unreachable
  }

  const excludedIds = new Set([...deletedIds, ...pendingDeleteIds]);

  if (serverResponded && serverInitialized) {
    const clientCards = mergeCartelaLists(excludedIds, idbCards, localCards);
    const serverCardNumbers = new Set(serverCards.map((c) => c.cardNumber));
    const pendingAdditions = clientCards.filter(
      (c) => pendingAddIds.has(c.id) && !serverCardNumbers.has(c.cardNumber)
    );

    // Clear stale pendingAddIds that are already deleted or superseded on server
    let pendingChanged = false;
    for (const id of Array.from(pendingAddIds)) {
      const card = clientCards.find((c) => c.id === id);
      if (!card || excludedIds.has(id) || serverCardNumbers.has(card.cardNumber)) {
        pendingAddIds.delete(id);
        pendingChanged = true;
      }
    }
    if (pendingChanged) {
      writeIdSet(addKey, pendingAddIds);
    }

    let authoritative = mergeCartelaLists(excludedIds, serverCards);

    if (pendingAdditions.length > 0) {
      try {
        const syncRes = await fetch('/api/cartelas/sync', {
          method: 'POST',
          headers: buildHeaders(token, true),
          credentials: 'include',
          body: JSON.stringify({ cartelas: pendingAdditions }),
          cache: 'no-store',
          keepalive: true,
        });
        if (syncRes.ok) {
          const syncData = (await syncRes.json().catch(() => ({}))) as {
            cartelas?: CartelaCard[];
          };
          for (const card of pendingAdditions) {
            pendingAddIds.delete(card.id);
          }
          writeIdSet(addKey, pendingAddIds);
          if (Array.isArray(syncData.cartelas)) {
            authoritative = mergeCartelaLists(excludedIds, syncData.cartelas);
          } else {
            authoritative = mergeCartelaLists(excludedIds, serverCards, pendingAdditions);
          }
        }
      } catch {
        authoritative = mergeCartelaLists(excludedIds, serverCards, pendingAdditions);
      }
    }

    writeLocalCartelas(userId, authoritative);
    await replaceIndexedDbCartelas(userId, authoritative);
    return { cartelas: authoritative, synced: true, unauthorized: false };
  }

  if (serverResponded && !serverInitialized) {
    const merged = mergeCartelaLists(excludedIds, idbCards, localCards);
    let authoritative = merged;
    if (merged.length > 0) {
      try {
        const syncRes = await fetch('/api/cartelas/sync', {
          method: 'POST',
          headers: buildHeaders(token, true),
          credentials: 'include',
          body: JSON.stringify({ cartelas: merged }),
          cache: 'no-store',
          keepalive: true,
        });
        if (syncRes.ok) {
          const syncData = (await syncRes.json().catch(() => ({}))) as {
            cartelas?: CartelaCard[];
          };
          for (const card of merged) {
            pendingAddIds.delete(card.id);
          }
          writeIdSet(addKey, pendingAddIds);
          if (Array.isArray(syncData.cartelas)) {
            authoritative = mergeCartelaLists(excludedIds, syncData.cartelas);
          }
        }
      } catch {
        // Retry on next sync
      }
    }
    writeLocalCartelas(userId, authoritative);
    await replaceIndexedDbCartelas(userId, authoritative);
    return { cartelas: authoritative, synced: true, unauthorized: false };
  }

  const fallback = mergeCartelaLists(excludedIds, idbCards, localCards);
  writeLocalCartelas(userId, fallback);
  return { cartelas: fallback, synced: false, unauthorized };
}

export async function persistNewCartela(
  card: CartelaCard,
  nextList: CartelaCard[],
  auth: OperatorRequestAuth
): Promise<CartelaMutationResult> {
  const { userId, token } = auth;
  if (!userId) {
    return { ok: false, syncedToServer: false, cartelas: nextList, error: 'Missing user account.' };
  }

  const addKey = pendingAddKey(userId);
  const delKey = pendingDeleteKey(userId);

  try {
    const res = await fetch('/api/cartelas', {
      method: 'POST',
      headers: buildHeaders(token, true),
      credentials: 'include',
      body: JSON.stringify(card),
      cache: 'no-store',
      keepalive: true,
    });

    const data = (await res.json().catch(() => ({}))) as {
      cartelas?: CartelaCard[];
      error?: string;
    };

    if (res.status === 401) {
      return {
        ok: false,
        syncedToServer: false,
        cartelas: readLocalCartelas(userId),
        unauthorized: true,
        error: data.error || 'Session expired. Please sign in again.',
      };
    }

    if (res.status === 409) {
      const serverList = Array.isArray(data.cartelas)
        ? [...data.cartelas].sort((a, b) => a.cardNumber - b.cardNumber)
        : readLocalCartelas(userId);
      const pendingAddIds = readIdSet(addKey);
      if (pendingAddIds.delete(card.id)) writeIdSet(addKey, pendingAddIds);
      writeLocalCartelas(userId, serverList);
      await replaceIndexedDbCartelas(userId, serverList);
      broadcastCartelasUpdated(userId, serverList);
      return {
        ok: false,
        syncedToServer: true,
        cartelas: serverList,
        error: data.error || `Cartela #${card.cardNumber} already exists in your Card List.`,
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        syncedToServer: false,
        cartelas: readLocalCartelas(userId),
        error: data.error || 'Failed to save cartela on server.',
      };
    }

    const serverList = Array.isArray(data.cartelas)
      ? [...data.cartelas].sort((a, b) => a.cardNumber - b.cardNumber)
      : nextList;

    const pendingAddIds = readIdSet(addKey);
    if (pendingAddIds.delete(card.id)) writeIdSet(addKey, pendingAddIds);
    const pendingDeleteIds = readIdSet(delKey);
    if (pendingDeleteIds.delete(card.id)) writeIdSet(delKey, pendingDeleteIds);

    writeLocalCartelas(userId, serverList);
    await replaceIndexedDbCartelas(userId, serverList);
    broadcastCartelasUpdated(userId, serverList);

    return { ok: true, syncedToServer: true, cartelas: serverList };
  } catch {
    // Offline fallback: queue card locally and auto-sync when connection returns
    const pendingAddIds = readIdSet(addKey);
    pendingAddIds.add(card.id);
    writeIdSet(addKey, pendingAddIds);

    const pendingDeleteIds = readIdSet(delKey);
    if (pendingDeleteIds.delete(card.id)) writeIdSet(delKey, pendingDeleteIds);

    writeLocalCartelas(userId, nextList);
    await putIndexedDbCartelas(userId, [card]);
    broadcastCartelasUpdated(userId, nextList);
    return { ok: true, syncedToServer: false, cartelas: nextList };
  }
}

export async function removePersistedCartela(
  id: string,
  nextList: CartelaCard[],
  auth: OperatorRequestAuth
): Promise<CartelaMutationResult> {
  const { userId, token } = auth;
  if (!userId) {
    return { ok: false, syncedToServer: false, cartelas: nextList, error: 'Missing user account.' };
  }

  const addKey = pendingAddKey(userId);
  const delKey = pendingDeleteKey(userId);

  try {
    const res = await fetch(`/api/cartelas/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: buildHeaders(token),
      credentials: 'include',
      cache: 'no-store',
      keepalive: true,
    });

    const data = (await res.json().catch(() => ({}))) as {
      cartelas?: CartelaCard[];
      error?: string;
    };

    if (res.status === 401) {
      return {
        ok: false,
        syncedToServer: false,
        cartelas: readLocalCartelas(userId),
        unauthorized: true,
        error: data.error || 'Session expired. Please sign in again.',
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        syncedToServer: false,
        cartelas: readLocalCartelas(userId),
        error: data.error || 'Failed to delete cartela from server.',
      };
    }

    const serverList = Array.isArray(data.cartelas)
      ? [...data.cartelas].sort((a, b) => a.cardNumber - b.cardNumber)
      : nextList;

    const pendingAddIds = readIdSet(addKey);
    if (pendingAddIds.delete(id)) writeIdSet(addKey, pendingAddIds);
    const pendingDeleteIds = readIdSet(delKey);
    if (pendingDeleteIds.delete(id)) writeIdSet(delKey, pendingDeleteIds);

    writeLocalCartelas(userId, serverList);
    await replaceIndexedDbCartelas(userId, serverList);
    broadcastCartelasUpdated(userId, serverList);

    return { ok: true, syncedToServer: true, cartelas: serverList };
  } catch {
    // Offline fallback: queue delete locally and auto-sync when connection returns
    const pendingAddIds = readIdSet(addKey);
    if (pendingAddIds.delete(id)) writeIdSet(addKey, pendingAddIds);

    const pendingDeleteIds = readIdSet(delKey);
    pendingDeleteIds.add(id);
    writeIdSet(delKey, pendingDeleteIds);

    writeLocalCartelas(userId, nextList);
    await deleteIndexedDbCartelas(userId, [id]);
    broadcastCartelasUpdated(userId, nextList);
    return { ok: true, syncedToServer: false, cartelas: nextList };
  }
}

import { AppSettings, DailyLedgerMap, DailyLedgerRecord, GameHistoryEntry } from '../types/bingo';
import { DAILY_LEDGER_STORE, HISTORY_STORE, openBingoDb } from './bingoDb';
import { OperatorRequestAuth } from './cartelaStorage';

const MAX_HISTORY_ENTRIES = 25000;

function safeKeyPart(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-zA-Z0-9_-]/g, '_');
}

function historyKey(userId: string): string {
  const safeId = userId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `sky1_u_${safeId}_history_v1`;
}

function usernameHistoryKey(username: string): string {
  return `sky1_uname_${safeKeyPart(username)}_history_v1`;
}

function dailyLedgerKey(userId: string): string {
  const safeId = userId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `sky1_u_${safeId}_daily_ledger_v1`;
}

function usernameDailyLedgerKey(username: string): string {
  return `sky1_uname_${safeKeyPart(username)}_daily_ledger_v1`;
}

function usernameDbNamespace(username: string): string {
  return `uname_${safeKeyPart(username)}`;
}

function roundBirr(value: number): number {
  return Math.round(value * 100) / 100;
}

export function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isValidDateKey(key: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(key);
}

function sanitizeLedgerRecord(raw: unknown): DailyLedgerRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.dateKey !== 'string' || !isValidDateKey(obj.dateKey)) return null;
  const games = Number(obj.games);
  const playersBet = Number(obj.playersBet);
  const playersWon = Number(obj.playersWon);
  const houseProfit = Number(obj.houseProfit);
  if (
    !Number.isFinite(games) ||
    games < 0 ||
    !Number.isFinite(playersBet) ||
    playersBet < 0 ||
    !Number.isFinite(playersWon) ||
    playersWon < 0 ||
    !Number.isFinite(houseProfit) ||
    houseProfit < 0
  ) {
    return null;
  }
  return {
    dateKey: obj.dateKey,
    games: Math.floor(games),
    playersBet: roundBirr(playersBet),
    playersWon: roundBirr(playersWon),
    houseProfit: roundBirr(houseProfit),
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined,
  };
}

function sanitizeLedgerMap(raw: unknown): DailyLedgerMap {
  if (!raw || typeof raw !== 'object') return {};
  const out: DailyLedgerMap = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const rec = sanitizeLedgerRecord(
      v && typeof v === 'object' ? { ...(v as Record<string, unknown>), dateKey: k } : null
    );
    if (rec && rec.games > 0) {
      out[rec.dateKey] = rec;
    }
  }
  return out;
}

export function computeDailyLedgerFromHistory(history: GameHistoryEntry[]): DailyLedgerMap {
  const out: DailyLedgerMap = {};
  for (const entry of history) {
    if (!entry || !entry.playedAt) continue;
    const playedDate = new Date(entry.playedAt);
    if (Number.isNaN(playedDate.getTime())) continue;

    const dateKey = toLocalDateKey(playedDate);
    const bet = roundBirr(entry.cartelaCount * entry.stakeAmount);
    const house = roundBirr(bet * (entry.commissionPercent / 100));
    const won = Math.max(0, roundBirr(bet - house));

    const prev = out[dateKey] ?? {
      dateKey,
      games: 0,
      playersBet: 0,
      playersWon: 0,
      houseProfit: 0,
      updatedAt: entry.playedAt,
    };

    out[dateKey] = {
      dateKey,
      games: prev.games + 1,
      playersBet: roundBirr(prev.playersBet + bet),
      playersWon: roundBirr(prev.playersWon + won),
      houseProfit: roundBirr(prev.houseProfit + house),
      updatedAt:
        !prev.updatedAt || Date.parse(entry.playedAt) >= Date.parse(prev.updatedAt)
          ? entry.playedAt
          : prev.updatedAt,
    };
  }
  return out;
}

/**
 * Monotonically merges daily accounting ledgers so a user's historical totals
 * can never shrink or disappear across updates, reloads, or history caps.
 */
export function mergeDailyLedgers(...ledgers: DailyLedgerMap[]): DailyLedgerMap {
  const merged: DailyLedgerMap = {};

  for (const ledger of ledgers) {
    if (!ledger || typeof ledger !== 'object') continue;
    for (const [key, rawRec] of Object.entries(ledger)) {
      const rec = sanitizeLedgerRecord(rawRec?.dateKey ? rawRec : { ...rawRec, dateKey: key });
      if (!rec || rec.games <= 0) continue;

      const existing = merged[rec.dateKey];
      if (!existing) {
        merged[rec.dateKey] = rec;
      } else {
        merged[rec.dateKey] = {
          dateKey: rec.dateKey,
          games: Math.max(existing.games, rec.games),
          playersBet: Math.max(existing.playersBet, rec.playersBet),
          playersWon: Math.max(existing.playersWon, rec.playersWon),
          houseProfit: Math.max(existing.houseProfit, rec.houseProfit),
          updatedAt:
            existing.updatedAt && rec.updatedAt
              ? Date.parse(rec.updatedAt) >= Date.parse(existing.updatedAt)
                ? rec.updatedAt
                : existing.updatedAt
              : rec.updatedAt || existing.updatedAt,
        };
      }
    }
  }

  return merged;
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

function readLocalHistoryByKey(storageKey: string): GameHistoryEntry[] {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as GameHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

function readLocalLedgerByKey(storageKey: string): DailyLedgerMap {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return {};
    return sanitizeLedgerMap(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function readLocalHistory(userId: string, username?: string): GameHistoryEntry[] {
  if (!userId && !username) return [];
  const primary = userId ? readLocalHistoryByKey(historyKey(userId)) : [];
  const byUsername = username ? readLocalHistoryByKey(usernameHistoryKey(username)) : [];
  return mergeHistoryLists(primary, byUsername);
}

export function readLocalDailyLedger(userId: string, username?: string): DailyLedgerMap {
  if (!userId && !username) return {};
  const primary = userId ? readLocalLedgerByKey(dailyLedgerKey(userId)) : {};
  const byUsername = username ? readLocalLedgerByKey(usernameDailyLedgerKey(username)) : {};
  return mergeDailyLedgers(primary, byUsername);
}

export function writeLocalHistory(
  userId: string,
  entries: GameHistoryEntry[],
  username?: string
): void {
  const payload = JSON.stringify(entries.slice(0, MAX_HISTORY_ENTRIES));
  if (userId) {
    try {
      window.localStorage.setItem(historyKey(userId), payload);
    } catch {
      // Ignore storage quota errors
    }
  }
  if (username) {
    try {
      window.localStorage.setItem(usernameHistoryKey(username), payload);
    } catch {
      // Ignore storage quota errors
    }
  }
}

export function writeLocalDailyLedger(
  userId: string,
  ledger: DailyLedgerMap,
  username?: string
): void {
  const payload = JSON.stringify(ledger);
  if (userId) {
    try {
      window.localStorage.setItem(dailyLedgerKey(userId), payload);
    } catch {
      // Ignore storage quota errors
    }
  }
  if (username) {
    try {
      window.localStorage.setItem(usernameDailyLedgerKey(username), payload);
    } catch {
      // Ignore storage quota errors
    }
  }
}

async function readIndexedDbHistory(namespace: string): Promise<GameHistoryEntry[]> {
  if (!namespace) return [];
  const db = await openBingoDb(namespace);
  if (!db) return [];

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(HISTORY_STORE, 'readonly');
      const store = tx.objectStore(HISTORY_STORE);
      const req = store.getAll();
      req.onsuccess = () =>
        resolve(Array.isArray(req.result) ? (req.result as GameHistoryEntry[]) : []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

async function readIndexedDbLedger(namespace: string): Promise<DailyLedgerMap> {
  if (!namespace) return {};
  const db = await openBingoDb(namespace);
  if (!db || !db.objectStoreNames.contains(DAILY_LEDGER_STORE)) return {};

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(DAILY_LEDGER_STORE, 'readonly');
      const store = tx.objectStore(DAILY_LEDGER_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = Array.isArray(req.result) ? req.result : [];
        const out: DailyLedgerMap = {};
        for (const item of list) {
          const rec = sanitizeLedgerRecord(item);
          if (rec && rec.games > 0) {
            out[rec.dateKey] = rec;
          }
        }
        resolve(out);
      };
      req.onerror = () => resolve({});
    } catch {
      resolve({});
    }
  });
}

/**
 * Additive write into IndexedDB (never clears existing entries so records can never be wiped).
 */
async function putIndexedDbHistory(
  namespace: string,
  entries: GameHistoryEntry[]
): Promise<void> {
  if (!namespace || entries.length === 0) return;
  const db = await openBingoDb(namespace);
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(HISTORY_STORE, 'readwrite');
      const store = tx.objectStore(HISTORY_STORE);
      for (const entry of entries) {
        if (entry && entry.id) {
          store.put(entry);
        }
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function putIndexedDbLedger(namespace: string, ledger: DailyLedgerMap): Promise<void> {
  const records = Object.values(ledger);
  if (!namespace || records.length === 0) return;
  const db = await openBingoDb(namespace);
  if (!db || !db.objectStoreNames.contains(DAILY_LEDGER_STORE)) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(DAILY_LEDGER_STORE, 'readwrite');
      const store = tx.objectStore(DAILY_LEDGER_STORE);
      for (const rec of records) {
        if (rec && rec.dateKey && rec.games > 0) {
          store.put(rec);
        }
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function mergeSingleHistoryEntry(
  existing: GameHistoryEntry,
  candidate: GameHistoryEntry
): GameHistoryEntry {
  const calledCount = Math.max(existing.calledCount ?? 0, candidate.calledCount ?? 0);
  const winnerCardNumber =
    existing.winnerCardNumber !== null && existing.winnerCardNumber !== undefined
      ? existing.winnerCardNumber
      : candidate.winnerCardNumber;
  return {
    ...existing,
    calledCount,
    winnerCardNumber,
    username: existing.username || candidate.username,
    operatorUserId: existing.operatorUserId || candidate.operatorUserId,
  };
}

export function mergeHistoryLists(...lists: GameHistoryEntry[][]): GameHistoryEntry[] {
  const byId = new Map<string, GameHistoryEntry>();

  for (const list of lists) {
    for (const entry of list) {
      if (!entry || typeof entry.id !== 'string' || !entry.id || !entry.playedAt) continue;
      const existing = byId.get(entry.id);
      if (!existing) {
        byId.set(entry.id, entry);
      } else {
        byId.set(entry.id, mergeSingleHistoryEntry(existing, entry));
      }
    }
  }

  return Array.from(byId.values())
    .sort((a, b) => Date.parse(b.playedAt) - Date.parse(a.playedAt))
    .slice(0, MAX_HISTORY_ENTRIES);
}

function findLedgerDeltas(serverLedger: DailyLedgerMap, mergedLedger: DailyLedgerMap): DailyLedgerMap {
  const deltas: DailyLedgerMap = {};
  for (const [dateKey, rec] of Object.entries(mergedLedger)) {
    const s = serverLedger[dateKey];
    if (
      !s ||
      rec.games > s.games ||
      rec.playersBet > s.playersBet ||
      rec.playersWon > s.playersWon ||
      rec.houseProfit > s.houseProfit
    ) {
      deltas[dateKey] = rec;
    }
  }
  return deltas;
}

export async function hydrateLedgerFromAllSources(
  auth: OperatorRequestAuth
): Promise<{ history: GameHistoryEntry[]; dailyLedger: DailyLedgerMap }> {
  const { userId, token, username } = auth;
  if (!userId) return { history: [], dailyLedger: {} };

  const localHistory = readLocalHistory(userId, username);
  const localLedger = readLocalDailyLedger(userId, username);
  const idbHistoryUser = await readIndexedDbHistory(userId);
  const idbLedgerUser = await readIndexedDbLedger(userId);
  const idbHistoryUsername = username ? await readIndexedDbHistory(usernameDbNamespace(username)) : [];
  const idbLedgerUsername = username ? await readIndexedDbLedger(usernameDbNamespace(username)) : {};

  let serverHistory: GameHistoryEntry[] = [];
  let serverLedger: DailyLedgerMap = {};
  let serverReachable = false;

  try {
    const res = await fetch(`/api/history?_=${Date.now()}`, {
      headers: buildHeaders(token),
      credentials: 'include',
      cache: 'no-store',
    });
    if (res.ok) {
      serverReachable = true;
      const data = (await res.json()) as {
        history?: GameHistoryEntry[];
        dailyLedger?: DailyLedgerMap;
      };
      if (Array.isArray(data.history)) {
        serverHistory = data.history;
      }
      if (data.dailyLedger && typeof data.dailyLedger === 'object') {
        serverLedger = sanitizeLedgerMap(data.dailyLedger);
      }
    }
  } catch {
    // Keep all client vaults if server is temporarily unreachable
  }

  const mergedHistory = mergeHistoryLists(
    serverHistory,
    idbHistoryUser,
    idbHistoryUsername,
    localHistory
  );

  const computedFromMergedHistory = computeDailyLedgerFromHistory(mergedHistory);
  const mergedLedger = mergeDailyLedgers(
    serverLedger,
    idbLedgerUser,
    idbLedgerUsername,
    localLedger,
    computedFromMergedHistory
  );

  // Persist merged snapshots additively across both userId and username vaults
  writeLocalHistory(userId, mergedHistory, username);
  writeLocalDailyLedger(userId, mergedLedger, username);
  await Promise.all([
    putIndexedDbHistory(userId, mergedHistory),
    putIndexedDbLedger(userId, mergedLedger),
    ...(username
      ? [
          putIndexedDbHistory(usernameDbNamespace(username), mergedHistory),
          putIndexedDbLedger(usernameDbNamespace(username), mergedLedger),
        ]
      : []),
  ]);

  if (serverReachable) {
    const serverIds = new Set(serverHistory.map((e) => e.id));
    const missingOnServer = mergedHistory.filter((e) => !serverIds.has(e.id));
    const ledgerDeltas = findLedgerDeltas(serverLedger, mergedLedger);
    if (missingOnServer.length > 0 || Object.keys(ledgerDeltas).length > 0) {
      try {
        await fetch('/api/history/sync', {
          method: 'POST',
          headers: buildHeaders(token, true),
          credentials: 'include',
          body: JSON.stringify({
            history: missingOnServer,
            dailyLedger: ledgerDeltas,
          }),
          cache: 'no-store',
          keepalive: true,
        });
      } catch {
        // Safe to retry on next wake/load
      }
    }
  }

  return { history: mergedHistory, dailyLedger: mergedLedger };
}

export async function hydrateHistoryFromAllSources(
  auth: OperatorRequestAuth
): Promise<GameHistoryEntry[]> {
  const result = await hydrateLedgerFromAllSources(auth);
  return result.history;
}

export function persistNewHistoryEntry(
  entry: GameHistoryEntry,
  nextList: GameHistoryEntry[],
  nextLedger: DailyLedgerMap,
  auth: OperatorRequestAuth
): void {
  const { userId, token, username } = auth;
  if (!userId) return;

  const computed = computeDailyLedgerFromHistory(nextList);
  const mergedLedger = mergeDailyLedgers(nextLedger, computed);

  writeLocalHistory(userId, nextList, username);
  writeLocalDailyLedger(userId, mergedLedger, username);
  void putIndexedDbHistory(userId, [entry]);
  void putIndexedDbLedger(userId, mergedLedger);
  if (username) {
    void putIndexedDbHistory(usernameDbNamespace(username), [entry]);
    void putIndexedDbLedger(usernameDbNamespace(username), mergedLedger);
  }

  const entryDateKey = toLocalDateKey(new Date(entry.playedAt));
  const entryDayRecord = mergedLedger[entryDateKey];

  void fetch('/api/history', {
    method: 'POST',
    headers: buildHeaders(token, true),
    credentials: 'include',
    body: JSON.stringify({
      ...entry,
      dailyLedgerSnapshot: entryDayRecord,
    }),
    cache: 'no-store',
    keepalive: true,
  }).catch(() => {
    // Entry remains stored permanently in local vaults until sync succeeds
  });
}

export function persistUpdatedHistoryEntry(
  entry: GameHistoryEntry,
  nextList: GameHistoryEntry[],
  auth: OperatorRequestAuth
): void {
  const { userId, token, username } = auth;
  if (!userId) return;

  writeLocalHistory(userId, nextList, username);
  void putIndexedDbHistory(userId, [entry]);
  if (username) {
    void putIndexedDbHistory(usernameDbNamespace(username), [entry]);
  }
  void fetch(`/api/history/${encodeURIComponent(entry.id)}`, {
    method: 'PATCH',
    headers: buildHeaders(token, true),
    credentials: 'include',
    body: JSON.stringify({
      calledCount: entry.calledCount,
      winnerCardNumber: entry.winnerCardNumber,
    }),
    cache: 'no-store',
    keepalive: true,
  }).catch(() => {
    // Entry remains updated locally
  });
}

export async function hydrateSettingsFromServer(
  localSettings: AppSettings,
  hasSavedLocalSettings: boolean,
  auth: OperatorRequestAuth
): Promise<AppSettings | null> {
  if (!auth.userId) return null;
  try {
    const res = await fetch('/api/settings', {
      headers: buildHeaders(auth.token),
      credentials: 'include',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      settings?: Partial<AppSettings> | null;
      source?: 'user' | 'default';
    };

    if (data.source === 'user' && data.settings && Object.keys(data.settings).length > 0) {
      return { ...localSettings, ...data.settings };
    }

    if (hasSavedLocalSettings) {
      await fetch('/api/settings', {
        method: 'PUT',
        headers: buildHeaders(auth.token, true),
        credentials: 'include',
        body: JSON.stringify(localSettings),
        cache: 'no-store',
        keepalive: true,
      });
      return null;
    }

    if (data.settings && Object.keys(data.settings).length > 0) {
      const merged = { ...localSettings, ...data.settings };
      await fetch('/api/settings', {
        method: 'PUT',
        headers: buildHeaders(auth.token, true),
        credentials: 'include',
        body: JSON.stringify(merged),
        cache: 'no-store',
        keepalive: true,
      });
      return merged;
    }

    await fetch('/api/settings', {
      method: 'PUT',
      headers: buildHeaders(auth.token, true),
      credentials: 'include',
      body: JSON.stringify(localSettings),
      cache: 'no-store',
      keepalive: true,
    });
    return null;
  } catch {
    return null;
  }
}

export function persistSettingsToServer(
  settings: Partial<AppSettings>,
  auth: OperatorRequestAuth
): void {
  if (!auth.userId) return;
  void fetch('/api/settings', {
    method: 'PUT',
    headers: buildHeaders(auth.token, true),
    credentials: 'include',
    body: JSON.stringify(settings),
    cache: 'no-store',
    keepalive: true,
  }).catch(() => {
    // Settings remain in localStorage
  });
}

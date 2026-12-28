import { AppSettings, CartelaCard, DailyLedgerMap, DailyLedgerRecord, GameHistoryEntry } from '../types/bingo';
import { AccountTransaction, GameControlState, SafeManagedUser } from '../types/manager';

interface OfflineProfileSeed {
  username?: string;
  displayName?: string;
  userId?: string;
  balance?: number;
  gamesCount?: number;
  settings?: Partial<AppSettings>;
}

interface OfflineUserDataBundle {
  cartelas?: CartelaCard[];
  deletedIds?: string[];
  history?: GameHistoryEntry[];
  dailyLedger?: DailyLedgerMap;
  settings?: Partial<AppSettings> | null;
}

interface OfflineFullDataSeed {
  users?: SafeManagedUser[];
  transactions?: AccountTransaction[];
  gameControl?: GameControlState;
  globalSettings?: Partial<AppSettings>;
  userDataByUsername?: Record<string, OfflineUserDataBundle>;
}

declare global {
  interface Window {
    __SKY1_OFFLINE_MODE__?: boolean;
    __SKY1_OFFLINE_FULL_MODE__?: boolean;
    __SKY1_OFFLINE_SEED_CARTELAS__?: CartelaCard[];
    __SKY1_OFFLINE_PROFILE__?: OfflineProfileSeed;
    __SKY1_OFFLINE_FULL_DATA__?: OfflineFullDataSeed;
    __SKY1_OFFLINE_AUDIO__?: Record<string, string>;
  }
}

interface OfflineStoredUser extends SafeManagedUser {
  passwordToken?: string | null;
}

interface OfflineStoreState {
  version: number;
  managerPasswordToken: string | null;
  activeUsername: string | null;
  users: OfflineStoredUser[];
  transactions: AccountTransaction[];
  gameControl: GameControlState;
  globalSettings: Partial<AppSettings>;
  userData: Record<
    string,
    {
      cartelas: CartelaCard[];
      deletedIds: string[];
      history: GameHistoryEntry[];
      dailyLedger: DailyLedgerMap;
      settings: Partial<AppSettings>;
    }
  >;
}

const STORE_KEY = 'sky1_offline_full_store_v2';
const LEGACY_KEYS = {
  user: 'sky1_offline_v1_user',
  loggedIn: 'sky1_offline_v1_logged_in',
  cartelas: 'sky1_offline_v1_cartelas',
  deletedIds: 'sky1_offline_v1_deleted_ids',
  history: 'sky1_offline_v1_history',
  dailyLedger: 'sky1_offline_v1_daily_ledger',
  settings: 'sky1_offline_v1_settings',
};

const OPERATOR_TOKEN_PREFIX = 'sky1-offline-op:';
const MANAGER_TOKEN = 'sky1-offline-manager-token';
const DEFAULT_USER_ID = 'SKY1OFFLINE1';
const ALNUM_UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function roundBirr(val: number): number {
  return Math.round(val * 100) / 100;
}

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Keep working in memory if storage quota is restricted on file://
  }
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function simpleLocalHash(secret: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < secret.length; i++) {
    const ch = secret.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + ((h2 << 6) >>> 0) + (h2 >>> 2);
    h2 = h2 >>> 0;
  }
  return `lh1_${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

function generateMixed12Id(existing: Set<string>): string {
  for (let attempt = 0; attempt < 40; attempt++) {
    let out = '';
    for (let i = 0; i < 12; i++) {
      out += ALNUM_UPPER[Math.floor(Math.random() * ALNUM_UPPER.length)];
    }
    if (!existing.has(out)) return out;
  }
  return `SKY${Date.now().toString(36).toUpperCase().slice(-9)}`;
}

function normalizeCartelaList(list: CartelaCard[] | undefined): CartelaCard[] {
  if (!Array.isArray(list)) return [];
  const byNumber = new Map<number, CartelaCard>();
  for (const card of list) {
    if (!card || typeof card.id !== 'string' || typeof card.cardNumber !== 'number') continue;
    if (!Array.isArray(card.columns) || card.columns.length !== 5) continue;
    byNumber.set(card.cardNumber, card);
  }
  return Array.from(byNumber.values()).sort((a, b) => a.cardNumber - b.cardNumber);
}

function defaultAppSettings(userId: string, overrides?: Partial<AppSettings> | null): Partial<AppSettings> {
  return {
    brandName: 'SKY1',
    userId,
    commissionPercent: 20,
    stakeAmount: 10,
    autoCallEnabled: false,
    callIntervalSeconds: 6,
    soundEnabled: true,
    realtimeCollection: false,
    rememberSelection: false,
    hideWinAmount: false,
    winnerType: '1-pattern',
    cartelaOption: 'Cartela Card',
    showBonusNumberInput: false,
    evenOddPlay: false,
    theme: 'Classic White',
    ...(overrides ?? {}),
  };
}

function mergeDailyLedgerWithHistory(
  history: GameHistoryEntry[],
  existingLedger: DailyLedgerMap
): DailyLedgerMap {
  const computed: DailyLedgerMap = {};
  for (const entry of history) {
    if (!entry?.playedAt) continue;
    const d = new Date(entry.playedAt);
    if (Number.isNaN(d.getTime())) continue;
    const dateKey = toLocalDateKey(d);
    const bet = roundBirr(entry.cartelaCount * entry.stakeAmount);
    const house = roundBirr((bet * entry.commissionPercent) / 100);
    const won = Math.max(0, roundBirr(bet - house));
    const prev = computed[dateKey] ?? {
      dateKey,
      games: 0,
      playersBet: 0,
      playersWon: 0,
      houseProfit: 0,
      updatedAt: entry.playedAt,
    };
    computed[dateKey] = {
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

  const merged: DailyLedgerMap = { ...existingLedger };
  for (const [k, rec] of Object.entries(computed)) {
    const prev = merged[k];
    if (!prev) {
      merged[k] = rec;
    } else {
      merged[k] = {
        dateKey: k,
        games: Math.max(prev.games, rec.games),
        playersBet: Math.max(prev.playersBet, rec.playersBet),
        playersWon: Math.max(prev.playersWon, rec.playersWon),
        houseProfit: Math.max(prev.houseProfit, rec.houseProfit),
        updatedAt: rec.updatedAt || prev.updatedAt,
      };
    }
  }
  return merged;
}

function toSafeClientUser(u: OfflineStoredUser, cardsCount: number): SafeManagedUser {
  const { passwordToken: _hidden, ...rest } = u;
  return {
    ...rest,
    displayUserId: rest.displayUserId || rest.id,
    cardsCount,
  };
}

function createInitialStore(): OfflineStoreState {
  const now = new Date().toISOString();
  const fullData = window.__SKY1_OFFLINE_FULL_DATA__;
  const seedCards = normalizeCartelaList(window.__SKY1_OFFLINE_SEED_CARTELAS__);

  // 1) Full-app package downloaded from Manager Account
  if (fullData && Array.isArray(fullData.users)) {
    const users: OfflineStoredUser[] = fullData.users
      .filter((u): u is SafeManagedUser => Boolean(u && u.username))
      .map((u) => {
        const uname = u.username.trim().toLowerCase();
        return {
          ...u,
          username: uname,
          displayUserId: u.displayUserId || u.id || DEFAULT_USER_ID,
          passwordToken: null, // Exported users can be unlocked or assigned passwords in Manager
        };
      });

    const userData: OfflineStoreState['userData'] = {};
    const incomingMap = fullData.userDataByUsername ?? {};
    for (const u of users) {
      const raw = incomingMap[u.username];
      const cartelas = normalizeCartelaList(raw?.cartelas);
      const history = Array.isArray(raw?.history) ? raw.history : [];
      const dailyLedger = mergeDailyLedgerWithHistory(history, raw?.dailyLedger ?? {});
      const settings = defaultAppSettings(u.displayUserId || u.id, {
        ...(fullData.globalSettings ?? {}),
        ...(raw?.settings ?? {}),
      });
      userData[u.username] = {
        cartelas,
        deletedIds: Array.isArray(raw?.deletedIds) ? raw.deletedIds : [],
        history,
        dailyLedger,
        settings,
      };
    }

    // Ensure at least one default account exists if Manager database was empty
    if (users.length === 0) {
      const fallbackUser: OfflineStoredUser = {
        id: DEFAULT_USER_ID,
        displayUserId: DEFAULT_USER_ID,
        username: 'sky1',
        displayName: 'SKY1',
        balance: 100000,
        status: 'active',
        totalCredited: 100000,
        totalDeducted: 0,
        totalGameFees: 0,
        totalBetHandled: 0,
        gamesCount: 0,
        createdAt: now,
        updatedAt: now,
        lastActiveAt: now,
        passwordToken: null,
      };
      users.push(fallbackUser);
      userData.sky1 = {
        cartelas: seedCards,
        deletedIds: [],
        history: [],
        dailyLedger: {},
        settings: defaultAppSettings(DEFAULT_USER_ID, fullData.globalSettings),
      };
    }

    return {
      version: 2,
      managerPasswordToken: null,
      activeUsername: users.length === 1 ? users[0].username : null,
      users,
      transactions: Array.isArray(fullData.transactions) ? fullData.transactions : [],
      gameControl: fullData.gameControl ?? {
        globalLocked: false,
        notice: '',
        updatedAt: now,
      },
      globalSettings: fullData.globalSettings ?? {},
      userData,
    };
  }

  // 2) Single-operator offline HTML package (also migrates any prior v1 offline state)
  const profile = window.__SKY1_OFFLINE_PROFILE__ ?? {};
  const legacyUser = safeReadJson<SafeManagedUser | null>(LEGACY_KEYS.user, null);
  const legacyLoggedIn = safeReadJson<boolean | null>(LEGACY_KEYS.loggedIn, null);
  const legacyCartelas = safeReadJson<CartelaCard[] | null>(LEGACY_KEYS.cartelas, null);
  const legacyDeletedIds = safeReadJson<string[]>(LEGACY_KEYS.deletedIds, []);
  const legacyHistory = safeReadJson<GameHistoryEntry[]>(LEGACY_KEYS.history, []);
  const legacyLedger = safeReadJson<DailyLedgerMap>(LEGACY_KEYS.dailyLedger, {});
  const legacySettings = safeReadJson<Partial<AppSettings> | null>(LEGACY_KEYS.settings, null);

  const username = (legacyUser?.username || profile.username || 'sky1').trim().toLowerCase() || 'sky1';
  const displayName = (legacyUser?.displayName || profile.displayName || profile.username || 'SKY1').trim() || 'SKY1';
  const displayUserId = (legacyUser?.displayUserId || profile.userId || DEFAULT_USER_ID).trim() || DEFAULT_USER_ID;
  const initialBalance =
    typeof legacyUser?.balance === 'number'
      ? roundBirr(legacyUser.balance)
      : typeof profile.balance === 'number' && Number.isFinite(profile.balance) && profile.balance > 0
        ? roundBirr(profile.balance)
        : 100000;

  const user: OfflineStoredUser = {
    id: legacyUser?.id || displayUserId,
    displayUserId,
    username,
    displayName,
    balance: initialBalance,
    status: 'active',
    totalCredited: legacyUser?.totalCredited ?? initialBalance,
    totalDeducted: legacyUser?.totalDeducted ?? 0,
    totalGameFees: legacyUser?.totalGameFees ?? 0,
    totalBetHandled: legacyUser?.totalBetHandled ?? 0,
    gamesCount: legacyUser?.gamesCount ?? Math.max(0, Math.floor(profile.gamesCount ?? 0)),
    createdAt: legacyUser?.createdAt || now,
    updatedAt: now,
    lastActiveAt: now,
    passwordToken: null,
  };

  const cartelas = normalizeCartelaList(Array.isArray(legacyCartelas) ? legacyCartelas : seedCards);
  const dailyLedger = mergeDailyLedgerWithHistory(legacyHistory, legacyLedger);
  const settings = defaultAppSettings(displayUserId, {
    ...(profile.settings ?? {}),
    ...(legacySettings ?? {}),
  });

  return {
    version: 2,
    managerPasswordToken: null,
    activeUsername: legacyLoggedIn === false ? null : username,
    users: [user],
    transactions: [],
    gameControl: {
      globalLocked: false,
      notice: '',
      updatedAt: now,
    },
    globalSettings: {},
    userData: {
      [username]: {
        cartelas,
        deletedIds: Array.isArray(legacyDeletedIds) ? legacyDeletedIds : [],
        history: Array.isArray(legacyHistory) ? legacyHistory : [],
        dailyLedger,
        settings,
      },
    },
  };
}

function parseBody(init?: RequestInit): Record<string, unknown> {
  if (!init?.body || typeof init.body !== 'string') return {};
  try {
    const parsed = JSON.parse(init.body);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function extractBearerHeader(init?: RequestInit): string {
  const headers = init?.headers;
  if (!headers) return '';
  if (headers instanceof Headers) {
    return headers.get('Authorization') || headers.get('authorization') || '';
  }
  if (Array.isArray(headers)) {
    const hit = headers.find(([k]) => k.toLowerCase() === 'authorization');
    return hit ? hit[1] : '';
  }
  return headers.Authorization || headers.authorization || '';
}

function extractToken(init?: RequestInit): string {
  const auth = extractBearerHeader(init);
  if (auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  return '';
}

function ensureUserBucket(state: OfflineStoreState, user: OfflineStoredUser) {
  if (!state.userData[user.username]) {
    state.userData[user.username] = {
      cartelas: [],
      deletedIds: [],
      history: [],
      dailyLedger: {},
      settings: defaultAppSettings(user.displayUserId || user.id, state.globalSettings),
    };
  }
  return state.userData[user.username];
}

function findUserByIdentifier(state: OfflineStoreState, raw: string): OfflineStoredUser | undefined {
  const needle = raw.trim().toLowerCase();
  return state.users.find(
    (u) =>
      u.id.toLowerCase() === needle ||
      (u.displayUserId || '').toLowerCase() === needle ||
      u.username.toLowerCase() === needle
  );
}

export function installOfflineFetchShim(): void {
  if (typeof window === 'undefined') return;
  window.__SKY1_OFFLINE_MODE__ = true;

  let state = safeReadJson<OfflineStoreState | null>(STORE_KEY, null);
  if (!state || state.version !== 2 || !Array.isArray(state.users)) {
    state = createInitialStore();
    safeWriteJson(STORE_KEY, state);
  }

  const persist = () => {
    safeWriteJson(STORE_KEY, state);
  };

  const tokenForUser = (username: string) => `${OPERATOR_TOKEN_PREFIX}${username}`;

  const resolveOperator = (init?: RequestInit): OfflineStoredUser | null => {
    const tok = extractToken(init);
    if (tok.startsWith(OPERATOR_TOKEN_PREFIX)) {
      const uname = tok.slice(OPERATOR_TOKEN_PREFIX.length).trim().toLowerCase();
      const found = state!.users.find((u) => u.username === uname);
      if (found) return found;
    }
    if (state!.activeUsername) {
      return state!.users.find((u) => u.username === state!.activeUsername) ?? null;
    }
    return null;
  };

  const isManagerAuthed = (init?: RequestInit): boolean => {
    return extractToken(init) === MANAGER_TOKEN;
  };

  // Seed remembered operator token only if single-user auto-login is active
  try {
    if (state.activeUsername) {
      window.localStorage.setItem('sky1_operator_token_v1', tokenForUser(state.activeUsername));
    }
  } catch {
    // Ignore storage errors
  }

  const originalFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url;

    let pathname = '';
    try {
      const parsedUrl = new URL(rawUrl, 'http://offline.local');
      pathname = parsedUrl.pathname;
    } catch {
      pathname = rawUrl.split('?')[0] || '';
    }

    if (!pathname.startsWith('/api/')) {
      if (originalFetch) {
        return originalFetch(input, init);
      }
      return jsonResponse({ error: 'Offline mode' }, 503);
    }

    const method = (init?.method || 'GET').toUpperCase();

    // =========================================================================
    // Public Cards Viewer API (#/cards)
    // =========================================================================
    if (pathname.startsWith('/api/public/cards/') && method === 'GET') {
      const target = decodeURIComponent(pathname.slice('/api/public/cards/'.length)).trim().toLowerCase();
      const user = findUserByIdentifier(state!, target);
      if (!user) {
        return jsonResponse({ error: 'Card list not found.' }, 404);
      }
      const bucket = ensureUserBucket(state!, user);
      const brandName =
        (typeof bucket.settings.brandName === 'string' && bucket.settings.brandName.trim()) ||
        (typeof state!.globalSettings.brandName === 'string' && state!.globalSettings.brandName.trim()) ||
        'SKY1';
      return jsonResponse({
        brandName,
        username: user.username,
        cartelas: bucket.cartelas,
      });
    }

    // =========================================================================
    // Operator Auth & Game Control API
    // =========================================================================
    if (pathname === '/api/operator/status') {
      return jsonResponse({
        accountsRequired: true,
        globalLocked: state!.gameControl.globalLocked,
        notice: state!.gameControl.notice,
      });
    }

    if (pathname === '/api/operator/me') {
      const user = resolveOperator(init);
      if (!user) {
        return jsonResponse({ error: 'Not signed in.' }, 401);
      }
      const bucket = ensureUserBucket(state!, user);
      if (user.status === 'blocked') {
        return jsonResponse(
          {
            error: 'Your account has been blocked by the Account Manager.',
            code: 'ACCOUNT_BLOCKED',
            user: toSafeClientUser(user, bucket.cartelas.length),
          },
          403
        );
      }
      return jsonResponse({
        token: tokenForUser(user.username),
        user: toSafeClientUser(user, bucket.cartelas.length),
        gameControl: state!.gameControl,
      });
    }

    if (pathname === '/api/operator/login' && method === 'POST') {
      const body = parseBody(init);
      const rawUsername = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
      const rawPassword = typeof body.password === 'string' ? body.password : '';
      if (!rawUsername) {
        return jsonResponse({ error: 'Enter username.' }, 400);
      }
      const user = state!.users.find((u) => u.username === rawUsername);
      if (!user) {
        return jsonResponse(
          { error: 'Account not found. Create it in Account Manager (#/manager) first.' },
          401
        );
      }
      if (user.status === 'blocked') {
        return jsonResponse({ error: 'Your account has been blocked by the Account Manager.' }, 403);
      }
      if (user.passwordToken && simpleLocalHash(rawPassword) !== user.passwordToken) {
        return jsonResponse({ error: 'Invalid username or password.' }, 401);
      }
      const now = new Date().toISOString();
      user.lastActiveAt = now;
      user.updatedAt = now;
      state!.activeUsername = user.username;
      persist();
      const bucket = ensureUserBucket(state!, user);
      return jsonResponse({
        token: tokenForUser(user.username),
        user: toSafeClientUser(user, bucket.cartelas.length),
        gameControl: state!.gameControl,
      });
    }

    if (pathname === '/api/operator/logout' && method === 'POST') {
      state!.activeUsername = null;
      persist();
      return jsonResponse({ ok: true });
    }

    if (pathname === '/api/operator/start-round' && method === 'POST') {
      const user = resolveOperator(init);
      if (!user) return jsonResponse({ error: 'Operator authentication required.' }, 401);
      const bucket = ensureUserBucket(state!, user);
      if (user.status === 'blocked') {
        return jsonResponse(
          {
            error: 'Your account has been blocked by the Account Manager.',
            code: 'ACCOUNT_BLOCKED',
            user: toSafeClientUser(user, bucket.cartelas.length),
          },
          403
        );
      }
      if (state!.gameControl.globalLocked) {
        return jsonResponse(
          {
            error: state!.gameControl.notice || 'Games are currently paused by the Manager.',
            code: 'GAME_LOCKED',
            user: toSafeClientUser(user, bucket.cartelas.length),
          },
          403
        );
      }

      const body = parseBody(init);
      const cardCount = Math.max(0, Number(body.cardCount) || 0);
      const stakeAmount = Math.max(0, Number(body.stakeAmount) || 0);
      const commissionPercent = Math.max(0, Math.min(100, Number(body.commissionPercent) || 0));
      const totalBet = roundBirr(cardCount * stakeAmount);
      const fee = roundBirr((totalBet * commissionPercent) / 100);
      const now = new Date().toISOString();

      // In offline full-app mode with multiple accounts, only enforce balance if running as full app AND user has a real balance ledger
      const isFullMode = Boolean(window.__SKY1_OFFLINE_FULL_MODE__);
      if (isFullMode && fee > 0 && user.balance < fee) {
        return jsonResponse(
          {
            error: `Insufficient balance (${user.balance.toFixed(2)} Birr). Top up in Account Manager (#/manager).`,
            code: 'INSUFFICIENT_BALANCE',
            user: toSafeClientUser(user, bucket.cartelas.length),
          },
          400
        );
      }

      user.gamesCount = Math.max(0, Math.floor(user.gamesCount || 0)) + 1;
      user.totalBetHandled = roundBirr((user.totalBetHandled || 0) + totalBet);
      user.totalGameFees = roundBirr((user.totalGameFees || 0) + fee);
      user.balance = Math.max(0, roundBirr((user.balance || 0) - fee));
      user.updatedAt = now;
      user.lastActiveAt = now;
      if (fee > 0) {
        state!.transactions.unshift({
          id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          userId: user.id,
          username: user.username,
          type: 'game_fee',
          amount: fee,
          balanceAfter: user.balance,
          note: `Round fee (${cardCount} cards × ${stakeAmount} Birr, ${commissionPercent}%)`,
          createdAt: now,
        });
        if (state!.transactions.length > 500) state!.transactions.length = 500;
      }
      persist();
      return jsonResponse({ user: toSafeClientUser(user, bucket.cartelas.length) });
    }

    // =========================================================================
    // Cartelas API (scoped per operator)
    // =========================================================================
    if (pathname === '/api/cartelas' && method === 'GET') {
      const user = resolveOperator(init);
      if (!user) return jsonResponse({ error: 'Operator authentication required.' }, 401);
      const bucket = ensureUserBucket(state!, user);
      return jsonResponse({
        cartelas: bucket.cartelas,
        deletedIds: bucket.deletedIds,
        initialized: true,
      });
    }

    if (pathname === '/api/cartelas' && method === 'POST') {
      const user = resolveOperator(init);
      if (!user) return jsonResponse({ error: 'Operator authentication required.' }, 401);
      const bucket = ensureUserBucket(state!, user);
      const card = parseBody(init) as unknown as CartelaCard;
      if (!card || typeof card.id !== 'string' || typeof card.cardNumber !== 'number') {
        return jsonResponse({ error: 'Invalid cartela payload.' }, 400);
      }
      const conflict = bucket.cartelas.find(
        (c) => c.cardNumber === card.cardNumber && c.id !== card.id
      );
      if (conflict) {
        return jsonResponse(
          { error: `Card #${card.cardNumber} already exists.`, cartelas: bucket.cartelas },
          409
        );
      }
      bucket.deletedIds = bucket.deletedIds.filter((id) => id !== card.id);
      bucket.cartelas = [...bucket.cartelas.filter((c) => c.id !== card.id && c.cardNumber !== card.cardNumber), card].sort(
        (a, b) => a.cardNumber - b.cardNumber
      );
      persist();
      return jsonResponse({ cartela: card, cartelas: bucket.cartelas });
    }

    if (pathname === '/api/cartelas/sync' && method === 'POST') {
      const user = resolveOperator(init);
      if (!user) return jsonResponse({ error: 'Operator authentication required.' }, 401);
      const bucket = ensureUserBucket(state!, user);
      const body = parseBody(init);
      const incoming = Array.isArray(body.cartelas) ? (body.cartelas as CartelaCard[]) : [];
      const deletedSet = new Set(bucket.deletedIds);
      const map = new Map<number, CartelaCard>();
      for (const c of bucket.cartelas) {
        if (!deletedSet.has(c.id)) map.set(c.cardNumber, c);
      }
      for (const c of incoming) {
        if (c && typeof c.id === 'string' && typeof c.cardNumber === 'number' && !deletedSet.has(c.id)) {
          if (!map.has(c.cardNumber)) map.set(c.cardNumber, c);
        }
      }
      bucket.cartelas = Array.from(map.values()).sort((a, b) => a.cardNumber - b.cardNumber);
      persist();
      return jsonResponse({ cartelas: bucket.cartelas });
    }

    if (pathname.startsWith('/api/cartelas/') && method === 'DELETE') {
      const user = resolveOperator(init);
      if (!user) return jsonResponse({ error: 'Operator authentication required.' }, 401);
      const bucket = ensureUserBucket(state!, user);
      const id = decodeURIComponent(pathname.slice('/api/cartelas/'.length));
      if (!bucket.deletedIds.includes(id)) bucket.deletedIds.push(id);
      bucket.cartelas = bucket.cartelas.filter((c) => c.id !== id);
      persist();
      return jsonResponse({ deleted: true, cartelas: bucket.cartelas });
    }

    // =========================================================================
    // History & Daily Ledger API (scoped per operator)
    // =========================================================================
    if (pathname === '/api/history' && method === 'GET') {
      const user = resolveOperator(init);
      if (!user) return jsonResponse({ error: 'Operator authentication required.' }, 401);
      const bucket = ensureUserBucket(state!, user);
      bucket.dailyLedger = mergeDailyLedgerWithHistory(bucket.history, bucket.dailyLedger);
      return jsonResponse({ history: bucket.history, dailyLedger: bucket.dailyLedger });
    }

    if (pathname === '/api/history' && method === 'POST') {
      const user = resolveOperator(init);
      if (!user) return jsonResponse({ error: 'Operator authentication required.' }, 401);
      const bucket = ensureUserBucket(state!, user);
      const body = parseBody(init) as Partial<GameHistoryEntry> & {
        dailyLedgerSnapshot?: DailyLedgerRecord;
      };
      if (!body.id || !body.playedAt) {
        return jsonResponse({ error: 'Invalid game history entry.' }, 400);
      }
      const entry: GameHistoryEntry = {
        id: body.id,
        playedAt: body.playedAt,
        cartelaCount: Number(body.cartelaCount) || 0,
        stakeAmount: Number(body.stakeAmount) || 0,
        commissionPercent: Number(body.commissionPercent) || 0,
        calledCount: Number(body.calledCount) || 0,
        winnerCardNumber: typeof body.winnerCardNumber === 'number' ? body.winnerCardNumber : null,
        username: user.username,
        operatorUserId: user.id,
      };
      bucket.history = [entry, ...bucket.history.filter((h) => h.id !== entry.id)].sort(
        (a, b) => Date.parse(b.playedAt) - Date.parse(a.playedAt)
      );
      if (body.dailyLedgerSnapshot?.dateKey) {
        const snap = body.dailyLedgerSnapshot;
        const prev = bucket.dailyLedger[snap.dateKey];
        bucket.dailyLedger[snap.dateKey] = prev
          ? {
              dateKey: snap.dateKey,
              games: Math.max(prev.games, snap.games),
              playersBet: Math.max(prev.playersBet, snap.playersBet),
              playersWon: Math.max(prev.playersWon, snap.playersWon),
              houseProfit: Math.max(prev.houseProfit, snap.houseProfit),
              updatedAt: snap.updatedAt || prev.updatedAt,
            }
          : snap;
      }
      bucket.dailyLedger = mergeDailyLedgerWithHistory(bucket.history, bucket.dailyLedger);
      persist();
      return jsonResponse({ entry, history: bucket.history, dailyLedger: bucket.dailyLedger });
    }

    if (pathname.startsWith('/api/history/') && method === 'PATCH') {
      const user = resolveOperator(init);
      if (!user) return jsonResponse({ error: 'Operator authentication required.' }, 401);
      const bucket = ensureUserBucket(state!, user);
      const id = decodeURIComponent(pathname.slice('/api/history/'.length));
      const body = parseBody(init);
      const idx = bucket.history.findIndex((h) => h.id === id);
      if (idx === -1) return jsonResponse({ error: 'Not found' }, 404);
      const next: GameHistoryEntry = {
        ...bucket.history[idx],
        ...(typeof body.calledCount === 'number' ? { calledCount: body.calledCount } : {}),
        ...(body.winnerCardNumber !== undefined
          ? { winnerCardNumber: body.winnerCardNumber as number | null }
          : {}),
      };
      bucket.history[idx] = next;
      bucket.dailyLedger = mergeDailyLedgerWithHistory(bucket.history, bucket.dailyLedger);
      persist();
      return jsonResponse({ entry: next });
    }

    if (pathname === '/api/history/sync' && method === 'POST') {
      const user = resolveOperator(init);
      if (!user) return jsonResponse({ error: 'Operator authentication required.' }, 401);
      const bucket = ensureUserBucket(state!, user);
      const body = parseBody(init);
      const incoming = Array.isArray(body.history) ? (body.history as GameHistoryEntry[]) : [];
      const byId = new Map<string, GameHistoryEntry>();
      for (const h of bucket.history) byId.set(h.id, h);
      for (const h of incoming) {
        if (h?.id && h?.playedAt) {
          const prev = byId.get(h.id);
          if (!prev || h.calledCount >= prev.calledCount) byId.set(h.id, h);
        }
      }
      bucket.history = Array.from(byId.values()).sort(
        (a, b) => Date.parse(b.playedAt) - Date.parse(a.playedAt)
      );
      const incomingLedger =
        body.dailyLedger && typeof body.dailyLedger === 'object'
          ? (body.dailyLedger as DailyLedgerMap)
          : {};
      bucket.dailyLedger = mergeDailyLedgerWithHistory(bucket.history, {
        ...incomingLedger,
        ...bucket.dailyLedger,
      });
      persist();
      return jsonResponse({ history: bucket.history, dailyLedger: bucket.dailyLedger });
    }

    // =========================================================================
    // Settings API (scoped per operator)
    // =========================================================================
    if (pathname === '/api/settings' && method === 'GET') {
      const user = resolveOperator(init);
      if (!user) return jsonResponse({ error: 'Operator authentication required.' }, 401);
      const bucket = ensureUserBucket(state!, user);
      return jsonResponse({
        settings: {
          ...state!.globalSettings,
          ...bucket.settings,
          userId: user.displayUserId || user.id,
        },
        source: 'user',
      });
    }

    if (pathname === '/api/settings' && method === 'PUT') {
      const user = resolveOperator(init);
      if (!user) return jsonResponse({ error: 'Operator authentication required.' }, 401);
      const bucket = ensureUserBucket(state!, user);
      const patch = parseBody(init) as Partial<AppSettings>;
      delete patch.userId;
      bucket.settings = {
        ...bucket.settings,
        ...patch,
        userId: user.displayUserId || user.id,
      };
      persist();
      return jsonResponse({ settings: bucket.settings });
    }

    // =========================================================================
    // Manager Back Office API (#/manager)
    // =========================================================================
    if (pathname === '/api/manager/auth/status' && method === 'GET') {
      return jsonResponse({
        configured: Boolean(state!.managerPasswordToken),
        envManaged: false,
      });
    }

    if (pathname === '/api/manager/auth/setup' && method === 'POST') {
      const body = parseBody(init);
      const pw = typeof body.password === 'string' ? body.password : '';
      if (pw.length < 4 || pw.length > 128) {
        return jsonResponse({ error: 'Password must be between 4 and 128 characters.' }, 400);
      }
      if (state!.managerPasswordToken) {
        return jsonResponse({ error: 'Manager password is already configured.' }, 409);
      }
      state!.managerPasswordToken = simpleLocalHash(pw);
      persist();
      return jsonResponse({ token: MANAGER_TOKEN });
    }

    if (pathname === '/api/manager/auth/login' && method === 'POST') {
      const body = parseBody(init);
      const pw = typeof body.password === 'string' ? body.password : '';
      if (!state!.managerPasswordToken) {
        return jsonResponse({ error: 'Manager password is not set up yet.' }, 409);
      }
      if (simpleLocalHash(pw) !== state!.managerPasswordToken) {
        return jsonResponse({ error: 'Invalid manager password.' }, 401);
      }
      return jsonResponse({ token: MANAGER_TOKEN });
    }

    if (pathname.startsWith('/api/manager/')) {
      if (!isManagerAuthed(init)) {
        return jsonResponse({ error: 'Manager authentication required.' }, 401);
      }

      if (pathname === '/api/manager/auth/password' && method === 'PATCH') {
        const body = parseBody(init);
        const currentPw = typeof body.currentPassword === 'string' ? body.currentPassword : '';
        const newPw = typeof body.newPassword === 'string' ? body.newPassword : '';
        if (newPw.length < 4 || newPw.length > 128) {
          return jsonResponse({ error: 'New password must be between 4 and 128 characters.' }, 400);
        }
        if (state!.managerPasswordToken && simpleLocalHash(currentPw) !== state!.managerPasswordToken) {
          return jsonResponse({ error: 'Current manager password is incorrect.' }, 401);
        }
        state!.managerPasswordToken = simpleLocalHash(newPw);
        persist();
        return jsonResponse({ updated: true });
      }

      if (pathname === '/api/manager/overview' && method === 'GET') {
        const safeUsers = state!.users.map((u) => {
          const bucket = ensureUserBucket(state!, u);
          return toSafeClientUser(u, bucket.cartelas.length);
        });
        const allHistory: GameHistoryEntry[] = [];
        for (const u of state!.users) {
          const bucket = ensureUserBucket(state!, u);
          for (const h of bucket.history) {
            allHistory.push({ ...h, username: h.username || u.username, operatorUserId: h.operatorUserId || u.id });
          }
        }
        allHistory.sort((a, b) => Date.parse(b.playedAt) - Date.parse(a.playedAt));

        let totalPlayersBet = 0;
        let totalHouseProfit = 0;
        for (const h of allHistory) {
          const bet = h.cartelaCount * h.stakeAmount;
          totalPlayersBet += bet;
          totalHouseProfit += (bet * h.commissionPercent) / 100;
        }

        return jsonResponse({
          users: safeUsers,
          transactions: state!.transactions.slice(0, 500),
          history: allHistory.slice(0, 500),
          gameControl: state!.gameControl,
          settings: state!.globalSettings,
          summary: {
            totalUsers: safeUsers.length,
            activeUsers: safeUsers.filter((u) => u.status === 'active').length,
            blockedUsers: safeUsers.filter((u) => u.status === 'blocked').length,
            totalBalance: roundBirr(safeUsers.reduce((s, u) => s + u.balance, 0)),
            totalCredited: roundBirr(safeUsers.reduce((s, u) => s + u.totalCredited, 0)),
            totalDeducted: roundBirr(safeUsers.reduce((s, u) => s + u.totalDeducted, 0)),
            totalGameFees: roundBirr(safeUsers.reduce((s, u) => s + u.totalGameFees, 0)),
            totalGames: allHistory.length,
            totalPlayersBet: roundBirr(totalPlayersBet),
            totalHouseProfit: roundBirr(totalHouseProfit),
          },
        });
      }

      if (pathname === '/api/manager/users' && method === 'POST') {
        const body = parseBody(init);
        const rawUsername = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
        const displayName = typeof body.displayName === 'string' ? body.displayName.trim().slice(0, 60) : '';
        const password = typeof body.password === 'string' ? body.password : '';
        const initialBalanceRaw = typeof body.initialBalance === 'number' ? body.initialBalance : 0;

        if (!/^[a-z0-9_.-]{2,32}$/.test(rawUsername)) {
          return jsonResponse({ error: 'Username must be 2-32 characters (letters, numbers, _, ., -).' }, 400);
        }
        if (password.length < 4 || password.length > 128) {
          return jsonResponse({ error: 'Password must be between 4 and 128 characters.' }, 400);
        }
        if (state!.users.some((u) => u.username === rawUsername)) {
          return jsonResponse({ error: `Username "${rawUsername}" already exists.` }, 409);
        }

        const existingIds = new Set(state!.users.flatMap((u) => [u.id, u.displayUserId || '']));
        const newId = generateMixed12Id(existingIds);
        const initialBalance = Math.max(0, roundBirr(Number.isFinite(initialBalanceRaw) ? initialBalanceRaw : 0));
        const now = new Date().toISOString();
        const newUser: OfflineStoredUser = {
          id: newId,
          displayUserId: newId,
          username: rawUsername,
          displayName: displayName || rawUsername,
          passwordToken: simpleLocalHash(password),
          balance: initialBalance,
          status: 'active',
          totalCredited: initialBalance,
          totalDeducted: 0,
          totalGameFees: 0,
          totalBetHandled: 0,
          gamesCount: 0,
          createdAt: now,
          updatedAt: now,
          lastActiveAt: null,
        };
        state!.users.push(newUser);
        state!.userData[rawUsername] = {
          cartelas: [],
          deletedIds: [],
          history: [],
          dailyLedger: {},
          settings: defaultAppSettings(newId, state!.globalSettings),
        };
        if (initialBalance > 0) {
          state!.transactions.unshift({
            id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            userId: newId,
            username: rawUsername,
            type: 'credit',
            amount: initialBalance,
            balanceAfter: initialBalance,
            note: 'Initial opening balance',
            createdAt: now,
          });
        }
        persist();
        return jsonResponse({ user: toSafeClientUser(newUser, 0) }, 201);
      }

      if (pathname === '/api/manager/copy-cartelas' && method === 'POST') {
        const body = parseBody(init);
        const sourceRaw = typeof body.sourceUserId === 'string' ? body.sourceUserId.trim() : '';
        const targetRaw = typeof body.targetUserId === 'string' ? body.targetUserId.trim() : '';
        const mode: 'merge' | 'replace' = body.mode === 'replace' ? 'replace' : 'merge';
        const sourceUser = findUserByIdentifier(state!, sourceRaw);
        const targetUser = findUserByIdentifier(state!, targetRaw);
        if (!sourceUser) return jsonResponse({ error: `Source user "${sourceRaw}" was not found.` }, 404);
        if (!targetUser) return jsonResponse({ error: `Target user "${targetRaw}" was not found.` }, 404);
        if (sourceUser.username === targetUser.username) {
          return jsonResponse({ error: 'Source and target accounts must be different.' }, 400);
        }
        const srcBucket = ensureUserBucket(state!, sourceUser);
        const tgtBucket = ensureUserBucket(state!, targetUser);

        let copiedCount = 0;
        let skippedCount = 0;
        if (mode === 'replace') {
          tgtBucket.cartelas = srcBucket.cartelas.map((c) => ({
            ...c,
            id: `${targetUser.username}-${c.cardNumber}-${Math.random().toString(36).slice(2, 6)}`,
          }));
          tgtBucket.deletedIds = [];
          copiedCount = tgtBucket.cartelas.length;
        } else {
          const existingNums = new Set(tgtBucket.cartelas.map((c) => c.cardNumber));
          for (const c of srcBucket.cartelas) {
            if (existingNums.has(c.cardNumber)) {
              skippedCount++;
              continue;
            }
            tgtBucket.cartelas.push({
              ...c,
              id: `${targetUser.username}-${c.cardNumber}-${Math.random().toString(36).slice(2, 6)}`,
            });
            copiedCount++;
          }
          tgtBucket.cartelas.sort((a, b) => a.cardNumber - b.cardNumber);
        }
        persist();
        return jsonResponse({
          sourceUsername: sourceUser.username,
          targetUsername: targetUser.username,
          mode,
          sourceCardCount: srcBucket.cartelas.length,
          copiedCount,
          skippedCount,
          totalTargetCards: tgtBucket.cartelas.length,
        });
      }

      const balanceMatch = pathname.match(/^\/api\/manager\/users\/([^/]+)\/balance$/);
      if (balanceMatch && method === 'POST') {
        const user = findUserByIdentifier(state!, decodeURIComponent(balanceMatch[1]));
        if (!user) return jsonResponse({ error: 'User not found.' }, 404);
        const body = parseBody(init);
        const action = body.action;
        const amount = roundBirr(Number(body.amount) || 0);
        const note = typeof body.note === 'string' ? body.note.trim().slice(0, 120) : '';
        if (amount <= 0) return jsonResponse({ error: 'Amount must be a positive number.' }, 400);
        if (action === 'deduct' && user.balance < amount) {
          return jsonResponse({ error: 'Insufficient balance to deduct.' }, 400);
        }
        const now = new Date().toISOString();
        if (action === 'credit') {
          user.balance = roundBirr(user.balance + amount);
          user.totalCredited = roundBirr(user.totalCredited + amount);
        } else {
          user.balance = roundBirr(user.balance - amount);
          user.totalDeducted = roundBirr(user.totalDeducted + amount);
        }
        user.updatedAt = now;
        const tx: AccountTransaction = {
          id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          userId: user.id,
          username: user.username,
          type: action === 'credit' ? 'credit' : 'deduct',
          amount,
          balanceAfter: user.balance,
          note: note || (action === 'credit' ? 'Manager credit' : 'Manager deduction'),
          createdAt: now,
        };
        state!.transactions.unshift(tx);
        persist();
        const bucket = ensureUserBucket(state!, user);
        return jsonResponse({ user: toSafeClientUser(user, bucket.cartelas.length), transaction: tx });
      }

      const statusMatch = pathname.match(/^\/api\/manager\/users\/([^/]+)\/status$/);
      if (statusMatch && method === 'PATCH') {
        const user = findUserByIdentifier(state!, decodeURIComponent(statusMatch[1]));
        if (!user) return jsonResponse({ error: 'User not found.' }, 404);
        const body = parseBody(init);
        if (body.status !== 'active' && body.status !== 'blocked') {
          return jsonResponse({ error: 'Status must be active or blocked.' }, 400);
        }
        user.status = body.status;
        user.updatedAt = new Date().toISOString();
        persist();
        const bucket = ensureUserBucket(state!, user);
        return jsonResponse({ user: toSafeClientUser(user, bucket.cartelas.length) });
      }

      const pwMatch = pathname.match(/^\/api\/manager\/users\/([^/]+)\/password$/);
      if (pwMatch && method === 'PATCH') {
        const user = findUserByIdentifier(state!, decodeURIComponent(pwMatch[1]));
        if (!user) return jsonResponse({ error: 'User not found.' }, 404);
        const body = parseBody(init);
        const password = typeof body.password === 'string' ? body.password : '';
        if (password.length < 4 || password.length > 128) {
          return jsonResponse({ error: 'Password must be between 4 and 128 characters.' }, 400);
        }
        user.passwordToken = simpleLocalHash(password);
        user.updatedAt = new Date().toISOString();
        persist();
        return jsonResponse({ updated: true });
      }

      const deleteMatch = pathname.match(/^\/api\/manager\/users\/([^/]+)$/);
      if (deleteMatch && method === 'DELETE') {
        const target = findUserByIdentifier(state!, decodeURIComponent(deleteMatch[1]));
        if (!target) return jsonResponse({ error: 'User not found.' }, 404);
        state!.users = state!.users.filter((u) => u.id !== target.id);
        delete state!.userData[target.username];
        if (state!.activeUsername === target.username) {
          state!.activeUsername = null;
        }
        persist();
        return jsonResponse({ deleted: true });
      }

      if (pathname === '/api/manager/control' && method === 'PATCH') {
        const body = parseBody(init);
        const now = new Date().toISOString();
        state!.gameControl = {
          globalLocked:
            typeof body.globalLocked === 'boolean' ? body.globalLocked : state!.gameControl.globalLocked,
          notice:
            typeof body.notice === 'string' ? body.notice.trim().slice(0, 200) : state!.gameControl.notice,
          updatedAt: now,
        };
        if (body.settings && typeof body.settings === 'object') {
          const patch = { ...(body.settings as Partial<AppSettings>) };
          delete patch.userId;
          state!.globalSettings = { ...state!.globalSettings, ...patch };
          for (const u of state!.users) {
            const bucket = ensureUserBucket(state!, u);
            bucket.settings = { ...bucket.settings, ...patch, userId: u.displayUserId || u.id };
          }
        }
        persist();
        return jsonResponse({ gameControl: state!.gameControl, settings: state!.globalSettings });
      }

      if (pathname === '/api/manager/backup' && method === 'GET') {
        const userDataById: Record<string, unknown> = {};
        for (const u of state!.users) {
          userDataById[u.id] = ensureUserBucket(state!, u);
        }
        return jsonResponse({
          version: 1,
          exportedAt: new Date().toISOString(),
          users: state!.users.map((u) => toSafeClientUser(u, ensureUserBucket(state!, u).cartelas.length)),
          transactions: state!.transactions,
          gameControl: state!.gameControl,
          settings: state!.globalSettings,
          userData: userDataById,
        });
      }

      if (pathname === '/api/manager/restore' && method === 'POST') {
        const body = parseBody(init);
        const incomingUsers = Array.isArray(body.users) ? (body.users as OfflineStoredUser[]) : [];
        const incomingUserData =
          body.userData && typeof body.userData === 'object'
            ? (body.userData as Record<string, OfflineUserDataBundle>)
            : {};
        for (const raw of incomingUsers) {
          if (!raw?.username) continue;
          const uname = raw.username.trim().toLowerCase();
          const existing = state!.users.find((u) => u.username === uname);
          if (!existing) {
            state!.users.push({
              ...raw,
              username: uname,
              displayUserId: raw.displayUserId || raw.id,
              passwordToken: null,
            });
          } else {
            Object.assign(existing, { ...raw, username: uname, passwordToken: existing.passwordToken ?? null });
          }
          const ud = incomingUserData[raw.id];
          if (ud) {
            state!.userData[uname] = {
              cartelas: normalizeCartelaList(ud.cartelas),
              deletedIds: Array.isArray(ud.deletedIds) ? ud.deletedIds : [],
              history: Array.isArray(ud.history) ? ud.history : [],
              dailyLedger: mergeDailyLedgerWithHistory(ud.history ?? [], ud.dailyLedger ?? {}),
              settings: defaultAppSettings(raw.displayUserId || raw.id, ud.settings ?? state!.globalSettings),
            };
          }
        }
        if (Array.isArray(body.transactions)) {
          state!.transactions = body.transactions as AccountTransaction[];
        }
        if (body.gameControl && typeof body.gameControl === 'object') {
          state!.gameControl = body.gameControl as GameControlState;
        }
        persist();
        return jsonResponse({ restoredUsers: incomingUsers.length });
      }
    }

    return jsonResponse({ error: 'Not available in offline HTML mode.' }, 404);
  };
}

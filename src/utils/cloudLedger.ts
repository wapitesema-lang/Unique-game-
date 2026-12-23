import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { DailyLedgerMap, DailyLedgerRecord, GameHistoryEntry } from '../types/bingo';
import { AccountTransaction, GameControlState, SafeManagedUser } from '../types/manager';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

const USERNAME_RE = /^[a-z0-9_.-]{2,32}$/;
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function roundBirr(val: number): number {
  return Math.round(val * 100) / 100;
}

function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
}

function timestampToIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (value && typeof value === 'object' && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    try {
      return (value as { toDate: () => Date }).toDate().toISOString();
    } catch {
      // Fallback below
    }
  }
  if (typeof value === 'string' && !Number.isNaN(Date.parse(value))) {
    return value;
  }
  return new Date().toISOString();
}

export interface CloudOperatorAccount extends SafeManagedUser {
  ownerEmail: string;
}

function mapDocToOperator(id: string, data: Record<string, unknown>): CloudOperatorAccount {
  const username = typeof data.username === 'string' ? data.username : id;
  return {
    id: username,
    username,
    displayName: typeof data.displayName === 'string' && data.displayName ? data.displayName : username,
    ownerEmail: typeof data.ownerEmail === 'string' ? data.ownerEmail : '',
    balance: roundBirr(Number(data.balance ?? 0)),
    status: data.status === 'blocked' ? 'blocked' : 'active',
    totalCredited: roundBirr(Number(data.totalCredited ?? 0)),
    totalDeducted: roundBirr(Number(data.totalDeducted ?? 0)),
    totalGameFees: roundBirr(Number(data.totalGameFees ?? 0)),
    totalBetHandled: roundBirr(Number(data.totalBetHandled ?? 0)),
    gamesCount: Math.max(0, Math.floor(Number(data.gamesCount ?? 0))),
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
    lastActiveAt: data.lastActiveAt ? timestampToIso(data.lastActiveAt) : null,
  };
}

function mapDocToTransaction(id: string, data: Record<string, unknown>): AccountTransaction {
  const username = typeof data.username === 'string' ? data.username : '';
  const type =
    data.type === 'credit' || data.type === 'deduct' || data.type === 'game_fee'
      ? data.type
      : 'credit';
  return {
    id,
    userId: username,
    username,
    type,
    amount: roundBirr(Number(data.amount ?? 0)),
    balanceAfter: roundBirr(Number(data.balanceAfter ?? 0)),
    note: typeof data.note === 'string' ? data.note : '',
    createdAt: timestampToIso(data.createdAt),
  };
}

export async function createOrEnsureOperatorInCloud(params: {
  username: string;
  displayName?: string;
  ownerEmail?: string;
  initialBalance?: number;
  note?: string;
}): Promise<CloudOperatorAccount> {
  const uid = auth.currentUser?.uid;
  const username = normalizeUsername(params.username);
  if (!uid) throw new Error('Sign in with Google Cloud Sync first.');
  if (!USERNAME_RE.test(username)) {
    throw new Error('Username must be 2-32 characters (letters, numbers, _, ., -).');
  }

  const opPath = `operators/${username}`;
  const opRef = doc(db, 'operators', username);
  const initialBalance = Math.max(0, roundBirr(Number(params.initialBalance ?? 0)));
  const displayName = (params.displayName?.trim() || username).slice(0, 60);
  const ownerEmail = (params.ownerEmail?.trim().toLowerCase() || '').slice(0, 120);

  try {
    await runTransaction(db, async (tx) => {
      const existing = await tx.get(opRef);
      if (existing.exists()) {
        return;
      }
      tx.set(opRef, {
        username,
        displayName,
        ownerEmail,
        balance: initialBalance,
        status: 'active',
        totalCredited: initialBalance,
        totalDeducted: 0,
        totalGameFees: 0,
        totalBetHandled: 0,
        gamesCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (initialBalance > 0) {
        const txId = makeSafeId('tx');
        const txRef = doc(db, 'operators', username, 'transactions', txId);
        tx.set(txRef, {
          username,
          type: 'credit',
          amount: initialBalance,
          balanceAfter: initialBalance,
          note: (params.note?.trim() || 'Initial starting balance').slice(0, 200),
          actorUid: uid,
          createdAt: serverTimestamp(),
        });
      }
    });

    const snap = await getDoc(opRef);
    if (!snap.exists()) throw new Error('Failed to verify created cloud operator.');
    return mapDocToOperator(snap.id, snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, opPath);
  }
}

export async function fetchOperatorFromCloud(
  usernameRaw: string
): Promise<CloudOperatorAccount | null> {
  const username = normalizeUsername(usernameRaw);
  if (!USERNAME_RE.test(username)) return null;
  const opPath = `operators/${username}`;
  try {
    const snap = await getDoc(doc(db, 'operators', username));
    if (!snap.exists()) return null;
    return mapDocToOperator(snap.id, snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, opPath);
  }
}

export async function adjustBalanceInCloud(params: {
  username: string;
  action: 'credit' | 'deduct';
  amount: number;
  note?: string;
}): Promise<{ user: CloudOperatorAccount; transaction: AccountTransaction }> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sign in with Google Cloud Sync first.');
  const username = normalizeUsername(params.username);
  if (!USERNAME_RE.test(username)) throw new Error('Invalid username.');
  const amount = roundBirr(params.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Amount must be greater than 0.');
  }

  const opPath = `operators/${username}`;
  const opRef = doc(db, 'operators', username);
  const txId = makeSafeId('tx');
  const txRef = doc(db, 'operators', username, 'transactions', txId);
  const note = (
    params.note?.trim() ||
    (params.action === 'credit' ? 'Balance top-up' : 'Manual deduction')
  ).slice(0, 200);

  try {
    const result = await runTransaction(db, async (tx) => {
      const snap = await tx.get(opRef);
      if (!snap.exists()) {
        throw new Error(`Operator "${username}" not found in cloud database.`);
      }
      const data = snap.data() as Record<string, unknown>;
      const currentBalance = roundBirr(Number(data.balance ?? 0));
      if (params.action === 'deduct' && currentBalance < amount) {
        throw new Error(`Insufficient balance (${currentBalance.toFixed(2)} Birr available).`);
      }

      const nextBalance =
        params.action === 'credit'
          ? roundBirr(currentBalance + amount)
          : roundBirr(currentBalance - amount);
      const nextCredited =
        params.action === 'credit'
          ? roundBirr(Number(data.totalCredited ?? 0) + amount)
          : roundBirr(Number(data.totalCredited ?? 0));
      const nextDeducted =
        params.action === 'deduct'
          ? roundBirr(Number(data.totalDeducted ?? 0) + amount)
          : roundBirr(Number(data.totalDeducted ?? 0));

      tx.update(opRef, {
        balance: nextBalance,
        totalCredited: nextCredited,
        totalDeducted: nextDeducted,
        updatedAt: serverTimestamp(),
      });

      tx.set(txRef, {
        username,
        type: params.action,
        amount,
        balanceAfter: nextBalance,
        note,
        actorUid: uid,
        createdAt: serverTimestamp(),
      });

      return { nextBalance, nextCredited, nextDeducted, prevData: data };
    });

    const user = mapDocToOperator(username, {
      ...result.prevData,
      balance: result.nextBalance,
      totalCredited: result.nextCredited,
      totalDeducted: result.nextDeducted,
      updatedAt: new Date().toISOString(),
    });
    const transaction: AccountTransaction = {
      id: txId,
      userId: username,
      username,
      type: params.action,
      amount,
      balanceAfter: result.nextBalance,
      note,
      createdAt: new Date().toISOString(),
    };
    return { user, transaction };
  } catch (error) {
    if (error instanceof Error && error.message.includes('Insufficient balance')) {
      throw error;
    }
    if (error instanceof Error && error.message.includes('not found in cloud')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, opPath);
  }
}

export async function chargeRoundInCloud(params: {
  username: string;
  cardCount: number;
  stakeAmount: number;
  commissionPercent: number;
}): Promise<{ ok: true; user: CloudOperatorAccount; chargedFee: number } | { ok: false; error: string; code?: string; user?: CloudOperatorAccount }> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    return { ok: false, error: 'Not signed in to Cloud Sync.' };
  }
  const username = normalizeUsername(params.username);
  if (!USERNAME_RE.test(username)) {
    return { ok: false, error: 'Invalid operator username.' };
  }

  const grossBet = roundBirr(params.cardCount * params.stakeAmount);
  const houseFee = roundBirr((grossBet * params.commissionPercent) / 100);
  const opPath = `operators/${username}`;
  const opRef = doc(db, 'operators', username);
  const configRef = doc(db, 'config', 'game');

  try {
    const outcome = await runTransaction(db, async (tx) => {
      const [opSnap, cfgSnap] = await Promise.all([tx.get(opRef), tx.get(configRef)]);
      if (!opSnap.exists()) {
        return { ok: false as const, code: 'NOT_FOUND', error: `Account "${username}" is not synced to cloud yet.` };
      }
      if (cfgSnap.exists() && cfgSnap.data()?.globalLocked === true) {
        return {
          ok: false as const,
          code: 'GAME_LOCKED',
          error: (typeof cfgSnap.data()?.notice === 'string' && cfgSnap.data()?.notice) || 'Game access is currently paused by the Account Manager.',
        };
      }

      const data = opSnap.data() as Record<string, unknown>;
      const currentOp = mapDocToOperator(username, data);
      if (currentOp.status === 'blocked') {
        return {
          ok: false as const,
          code: 'ACCOUNT_BLOCKED',
          error: 'Your account is blocked. Contact the Account Manager for permission.',
          user: currentOp,
        };
      }
      if (currentOp.balance < houseFee) {
        return {
          ok: false as const,
          code: 'INSUFFICIENT_BALANCE',
          error: `Insufficient balance (${currentOp.balance.toFixed(2)} Birr available, ${houseFee.toFixed(2)} Birr required). Ask the Account Manager to top up your balance.`,
          user: currentOp,
        };
      }

      const nextBalance = roundBirr(currentOp.balance - houseFee);
      const nextGameFees = roundBirr(currentOp.totalGameFees + houseFee);
      const nextBetHandled = roundBirr(currentOp.totalBetHandled + grossBet);
      const nextGamesCount = currentOp.gamesCount + 1;

      tx.update(opRef, {
        balance: nextBalance,
        totalGameFees: nextGameFees,
        totalBetHandled: nextBetHandled,
        gamesCount: nextGamesCount,
        lastActiveAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (houseFee > 0) {
        const txId = makeSafeId('tx');
        const txRef = doc(db, 'operators', username, 'transactions', txId);
        tx.set(txRef, {
          username,
          type: 'game_fee',
          amount: houseFee,
          balanceAfter: nextBalance,
          note: `Game round (${params.cardCount} cards × ${params.stakeAmount} Br, ${params.commissionPercent}% cut)`.slice(0, 200),
          actorUid: uid,
          createdAt: serverTimestamp(),
        });
      }

      return {
        ok: true as const,
        chargedFee: houseFee,
        user: {
          ...currentOp,
          balance: nextBalance,
          totalGameFees: nextGameFees,
          totalBetHandled: nextBetHandled,
          gamesCount: nextGamesCount,
          lastActiveAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      };
    });

    return outcome;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, opPath);
  }
}

export async function updateOperatorFieldsInCloud(
  usernameRaw: string,
  patch: Partial<{ status: 'active' | 'blocked'; displayName: string; ownerEmail: string }>
): Promise<void> {
  const username = normalizeUsername(usernameRaw);
  const opPath = `operators/${username}`;
  const cleanPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.status === 'active' || patch.status === 'blocked') {
    cleanPatch.status = patch.status;
  }
  if (typeof patch.displayName === 'string') {
    cleanPatch.displayName = patch.displayName.trim().slice(0, 60);
  }
  if (typeof patch.ownerEmail === 'string') {
    cleanPatch.ownerEmail = patch.ownerEmail.trim().toLowerCase().slice(0, 120);
  }
  try {
    await updateDoc(doc(db, 'operators', username), cleanPatch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, opPath);
  }
}

export async function deleteOperatorInCloud(usernameRaw: string): Promise<void> {
  const username = normalizeUsername(usernameRaw);
  const opPath = `operators/${username}`;
  try {
    await deleteDoc(doc(db, 'operators', username));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, opPath);
  }
}

export async function saveGameConfigInCloud(params: {
  globalLocked: boolean;
  notice: string;
  stakeAmount: number;
  commissionPercent: number;
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sign in with Google Cloud Sync first.');
  const path = 'config/game';
  try {
    await setDoc(doc(db, 'config', 'game'), {
      globalLocked: Boolean(params.globalLocked),
      notice: params.notice.trim().slice(0, 200),
      stakeAmount: Math.max(0, Math.min(1000000, roundBirr(params.stakeAmount))),
      commissionPercent: Math.max(0, Math.min(100, roundBirr(params.commissionPercent))),
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeGameConfigInCloud(
  onUpdate: (config: GameControlState & { stakeAmount?: number; commissionPercent?: number }) => void
): () => void {
  const path = 'config/game';
  return onSnapshot(
    doc(db, 'config', 'game'),
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as Record<string, unknown>;
      onUpdate({
        globalLocked: Boolean(data.globalLocked),
        notice: typeof data.notice === 'string' ? data.notice : '',
        updatedAt: timestampToIso(data.updatedAt),
        stakeAmount: typeof data.stakeAmount === 'number' ? data.stakeAmount : undefined,
        commissionPercent:
          typeof data.commissionPercent === 'number' ? data.commissionPercent : undefined,
      });
    },
    (error) => {
      // Non-fatal if user not authorized to read yet
      console.warn('Cloud game config listener skipped:', path, error.message);
    }
  );
}

export function subscribeAllOperatorsInCloud(
  onUpdate: (operators: CloudOperatorAccount[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'operators';
  const q = query(collection(db, path), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      if (snapshot.empty && snapshot.metadata.fromCache) {
        return;
      }
      const list = snapshot.docs
        .map((d) => mapDocToOperator(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      onUpdate(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeAssignedOperatorsInCloud(
  ownerEmail: string,
  onUpdate: (operators: CloudOperatorAccount[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'operators';
  const q = query(
    collection(db, path),
    where('ownerEmail', '==', ownerEmail.trim().toLowerCase()),
    limit(50)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      if (snapshot.empty && snapshot.metadata.fromCache) {
        return;
      }
      const list = snapshot.docs.map((d) => mapDocToOperator(d.id, d.data() as Record<string, unknown>));
      onUpdate(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeOperatorInCloud(
  usernameRaw: string,
  onUpdate: (operator: CloudOperatorAccount | null) => void,
  onError?: (err: Error) => void
): () => void {
  const username = normalizeUsername(usernameRaw);
  const path = `operators/${username}`;
  return onSnapshot(
    doc(db, 'operators', username),
    (snap) => {
      if (!snap.exists()) {
        // Ignore cache misses while Firestore is still connecting to the server
        if (snap.metadata.fromCache) {
          return;
        }
        onUpdate(null);
        return;
      }
      onUpdate(mapDocToOperator(snap.id, snap.data() as Record<string, unknown>));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function fetchOperatorTransactionsFromCloud(
  usernameRaw: string,
  maxCount = 100
): Promise<AccountTransaction[]> {
  const username = normalizeUsername(usernameRaw);
  const path = `operators/${username}/transactions`;
  try {
    const q = query(
      collection(db, 'operators', username, 'transactions'),
      orderBy('createdAt', 'desc'),
      limit(maxCount)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapDocToTransaction(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchOperatorLedgerFromCloud(
  usernameRaw: string
): Promise<{ history: GameHistoryEntry[]; dailyLedger: DailyLedgerMap }> {
  const username = normalizeUsername(usernameRaw);
  const historyPath = `operators/${username}/history`;
  const ledgerPath = `operators/${username}/daily_ledger`;

  let history: GameHistoryEntry[] = [];
  const dailyLedger: DailyLedgerMap = {};

  try {
    const hQuery = query(
      collection(db, 'operators', username, 'history'),
      orderBy('playedAt', 'desc'),
      limit(500)
    );
    const hSnap = await getDocs(hQuery);
    history = hSnap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: typeof data.id === 'string' ? data.id : d.id,
        playedAt: typeof data.playedAt === 'string' ? data.playedAt : timestampToIso(data.createdAt),
        cartelaCount: Math.max(0, Math.floor(Number(data.cartelaCount ?? 0))),
        stakeAmount: roundBirr(Number(data.stakeAmount ?? 0)),
        commissionPercent: roundBirr(Number(data.commissionPercent ?? 0)),
        calledCount: Math.max(0, Math.min(75, Math.floor(Number(data.calledCount ?? 0)))),
        winnerCardNumber:
          typeof data.winnerCardNumber === 'number' && data.winnerCardNumber > 0
            ? Math.floor(data.winnerCardNumber)
            : null,
        username,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, historyPath);
  }

  try {
    const lQuery = query(collection(db, 'operators', username, 'daily_ledger'), limit(365));
    const lSnap = await getDocs(lQuery);
    for (const d of lSnap.docs) {
      const data = d.data() as Record<string, unknown>;
      const dateKey = typeof data.dateKey === 'string' ? data.dateKey : d.id;
      if (!DATE_KEY_RE.test(dateKey)) continue;
      const games = Math.floor(Number(data.games ?? 0));
      if (games <= 0) continue;
      dailyLedger[dateKey] = {
        dateKey,
        games,
        playersBet: roundBirr(Number(data.playersBet ?? 0)),
        playersWon: roundBirr(Number(data.playersWon ?? 0)),
        houseProfit: roundBirr(Number(data.houseProfit ?? 0)),
        updatedAt: timestampToIso(data.updatedAt),
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, ledgerPath);
  }

  return { history, dailyLedger };
}

export async function saveHistoryEntryToCloud(
  usernameRaw: string,
  entry: GameHistoryEntry
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const username = normalizeUsername(usernameRaw);
  const safeId = entry.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  if (!USERNAME_RE.test(username) || !safeId) return;

  const docPath = `operators/${username}/history/${safeId}`;
  const docRef = doc(db, 'operators', username, 'history', safeId);

  try {
    await runTransaction(db, async (tx) => {
      const existing = await tx.get(docRef);
      if (existing.exists()) {
        const cur = existing.data() as Record<string, unknown>;
        const nextCalled = Math.max(Number(cur.calledCount ?? 0), entry.calledCount ?? 0);
        const nextWinner =
          cur.winnerCardNumber !== null && cur.winnerCardNumber !== undefined
            ? cur.winnerCardNumber
            : entry.winnerCardNumber;
        if (nextCalled !== cur.calledCount || nextWinner !== cur.winnerCardNumber) {
          tx.update(docRef, {
            calledCount: Math.max(0, Math.min(75, Math.floor(nextCalled))),
            winnerCardNumber:
              typeof nextWinner === 'number' && nextWinner > 0 ? Math.floor(nextWinner) : null,
            updatedAt: serverTimestamp(),
          });
        }
        return;
      }

      tx.set(docRef, {
        id: safeId,
        username,
        playedAt: entry.playedAt.slice(0, 40),
        cartelaCount: Math.max(0, Math.min(10000, Math.floor(entry.cartelaCount))),
        stakeAmount: Math.max(0, Math.min(1000000, roundBirr(entry.stakeAmount))),
        commissionPercent: Math.max(0, Math.min(100, roundBirr(entry.commissionPercent))),
        calledCount: Math.max(0, Math.min(75, Math.floor(entry.calledCount))),
        winnerCardNumber:
          typeof entry.winnerCardNumber === 'number' && entry.winnerCardNumber > 0
            ? Math.floor(entry.winnerCardNumber)
            : null,
        ownerUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function upsertDailyLedgerToCloud(
  usernameRaw: string,
  record: DailyLedgerRecord
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const username = normalizeUsername(usernameRaw);
  if (!USERNAME_RE.test(username) || !DATE_KEY_RE.test(record.dateKey) || record.games <= 0) return;

  const docPath = `operators/${username}/daily_ledger/${record.dateKey}`;
  const docRef = doc(db, 'operators', username, 'daily_ledger', record.dateKey);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(docRef);
      if (!snap.exists()) {
        tx.set(docRef, {
          dateKey: record.dateKey,
          username,
          games: Math.max(1, Math.floor(record.games)),
          playersBet: Math.max(0, roundBirr(record.playersBet)),
          playersWon: Math.max(0, roundBirr(record.playersWon)),
          houseProfit: Math.max(0, roundBirr(record.houseProfit)),
          updatedAt: serverTimestamp(),
        });
        return;
      }

      const cur = snap.data() as Record<string, unknown>;
      const nextGames = Math.max(Math.floor(Number(cur.games ?? 0)), Math.floor(record.games));
      const nextBet = Math.max(roundBirr(Number(cur.playersBet ?? 0)), roundBirr(record.playersBet));
      const nextWon = Math.max(roundBirr(Number(cur.playersWon ?? 0)), roundBirr(record.playersWon));
      const nextProfit = Math.max(
        roundBirr(Number(cur.houseProfit ?? 0)),
        roundBirr(record.houseProfit)
      );

      if (
        nextGames > Number(cur.games ?? 0) ||
        nextBet > Number(cur.playersBet ?? 0) ||
        nextWon > Number(cur.playersWon ?? 0) ||
        nextProfit > Number(cur.houseProfit ?? 0)
      ) {
        tx.update(docRef, {
          games: nextGames,
          playersBet: nextBet,
          playersWon: nextWon,
          houseProfit: nextProfit,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function syncLocalUsersToCloud(localUsers: SafeManagedUser[]): Promise<number> {
  let created = 0;
  for (const user of localUsers) {
    const existing = await fetchOperatorFromCloud(user.username);
    if (!existing) {
      await createOrEnsureOperatorInCloud({
        username: user.username,
        displayName: user.displayName,
        ownerEmail: '',
        initialBalance: user.balance,
        note: 'Migrated existing local account to cloud',
      });
      created++;
    }
  }
  return created;
}

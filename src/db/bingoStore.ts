import crypto from 'node:crypto';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  accountTransactions,
  appSecrets,
  cartelas,
  cartelasDeleted,
  cartelasMeta,
  dailyLedger,
  gameControl,
  gameHistory,
  managedUsers,
  managerAuth,
  userSettings,
} from './schema.ts';

export const GLOBAL_SETTINGS_KEY = '__global__';
export const MAX_HISTORY_ENTRIES = 25000;
export const MAX_TRANSACTIONS = 5000;

export interface StoreManagerAuth {
  passwordHash: string;
  passwordSalt: string;
  createdAt: string;
}

export interface StoreManagedUser {
  id: string;
  username: string;
  displayName: string;
  passwordHash: string;
  passwordSalt: string;
  balance: number;
  status: 'active' | 'blocked';
  totalCredited: number;
  totalDeducted: number;
  totalGameFees: number;
  totalBetHandled: number;
  gamesCount: number;
  createdAt: string;
  updatedAt: string;
  lastActiveAt: string | null;
}

export interface StoreAccountTransaction {
  id: string;
  userId: string;
  username: string;
  type: 'credit' | 'deduct' | 'game_fee';
  amount: number;
  balanceAfter: number;
  note: string;
  createdAt: string;
}

export interface StoreGameControl {
  globalLocked: boolean;
  notice: string;
  updatedAt: string;
}

export interface StoreCartela {
  id: string;
  cardNumber: number;
  columns: [number[], number[], number[], number[], number[]];
  createdAt: string;
}

export interface StoreCartelasMeta {
  initialized: boolean;
  seedVersion: number;
  updatedAt: string;
}

export interface StoreGameHistoryEntry {
  id: string;
  playedAt: string;
  cartelaCount: number;
  stakeAmount: number;
  commissionPercent: number;
  calledCount: number;
  winnerCardNumber: number | null;
  username?: string;
  operatorUserId?: string;
}

export interface StoreDailyLedgerRecord {
  dateKey: string;
  games: number;
  playersBet: number;
  playersWon: number;
  houseProfit: number;
  updatedAt?: string;
}

export type StoreDailyLedgerMap = Record<string, StoreDailyLedgerRecord>;
export type StoreSettings = Record<string, string | number | boolean>;

function roundBirr(val: number): number {
  return Math.round(val * 100) / 100;
}

function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

function toDbError(context: string, error: unknown): Error {
  console.error(`[bingoStore] ${context} failed:`, error);
  return new Error('Database operation failed. Please try again later.', { cause: error });
}

function mapUserRow(row: typeof managedUsers.$inferSelect): StoreManagedUser {
  return {
    id: row.id,
    username: row.username,
    displayName: row.displayName,
    passwordHash: row.passwordHash,
    passwordSalt: row.passwordSalt,
    balance: roundBirr(Number(row.balance)),
    status: row.status === 'blocked' ? 'blocked' : 'active',
    totalCredited: roundBirr(Number(row.totalCredited)),
    totalDeducted: roundBirr(Number(row.totalDeducted)),
    totalGameFees: roundBirr(Number(row.totalGameFees)),
    totalBetHandled: roundBirr(Number(row.totalBetHandled)),
    gamesCount: Number(row.gamesCount),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    lastActiveAt: row.lastActiveAt ?? null,
  };
}

function mapTxRow(row: typeof accountTransactions.$inferSelect): StoreAccountTransaction {
  const txType =
    row.type === 'credit' || row.type === 'deduct' || row.type === 'game_fee'
      ? row.type
      : 'credit';
  return {
    id: row.id,
    userId: row.userId,
    username: row.username,
    type: txType,
    amount: roundBirr(Number(row.amount)),
    balanceAfter: roundBirr(Number(row.balanceAfter)),
    note: row.note,
    createdAt: row.createdAt,
  };
}

function mapCartelaRow(row: typeof cartelas.$inferSelect): StoreCartela {
  return {
    id: row.id,
    cardNumber: Number(row.cardNumber),
    columns: row.columns,
    createdAt: row.createdAt,
  };
}

function mapHistoryRow(row: typeof gameHistory.$inferSelect): StoreGameHistoryEntry {
  return {
    id: row.id,
    playedAt: row.playedAt,
    cartelaCount: Number(row.cartelaCount),
    stakeAmount: roundBirr(Number(row.stakeAmount)),
    commissionPercent: Number(row.commissionPercent),
    calledCount: Number(row.calledCount),
    winnerCardNumber: row.winnerCardNumber === null ? null : Number(row.winnerCardNumber),
    username: row.username,
    operatorUserId: row.operatorUserId ?? undefined,
  };
}

// ============================================================================
// App Secrets (Persistent session signing secret)
// ============================================================================

export async function getOrCreateAppSecret(key: string, candidateValue: string): Promise<string> {
  try {
    const existing = await db
      .select({ value: appSecrets.value })
      .from(appSecrets)
      .where(eq(appSecrets.key, key))
      .limit(1);
    if (existing[0]?.value) {
      return existing[0].value;
    }

    await db
      .insert(appSecrets)
      .values({ key, value: candidateValue })
      .onConflictDoNothing({ target: appSecrets.key });

    const after = await db
      .select({ value: appSecrets.value })
      .from(appSecrets)
      .where(eq(appSecrets.key, key))
      .limit(1);
    return after[0]?.value || candidateValue;
  } catch (err) {
    throw toDbError('getOrCreateAppSecret', err);
  }
}

export async function getAppSecret(key: string): Promise<string | null> {
  try {
    const rows = await db
      .select({ value: appSecrets.value })
      .from(appSecrets)
      .where(eq(appSecrets.key, key))
      .limit(1);
    return rows[0]?.value ?? null;
  } catch (err) {
    throw toDbError('getAppSecret', err);
  }
}

export async function setAppSecret(key: string, value: string): Promise<void> {
  try {
    await db
      .insert(appSecrets)
      .values({ key, value, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: appSecrets.key,
        set: { value, updatedAt: new Date() },
      });
  } catch (err) {
    throw toDbError('setAppSecret', err);
  }
}

// ============================================================================
// Manager Auth
// ============================================================================

export async function getManagerAuth(): Promise<StoreManagerAuth | null> {
  try {
    const rows = await db
      .select()
      .from(managerAuth)
      .where(eq(managerAuth.id, 1))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    return {
      passwordHash: row.passwordHash,
      passwordSalt: row.passwordSalt,
      createdAt: row.createdAt,
    };
  } catch (err) {
    throw toDbError('getManagerAuth', err);
  }
}

export async function createManagerAuthIfAbsent(
  record: StoreManagerAuth
): Promise<StoreManagerAuth | null> {
  try {
    const inserted = await db
      .insert(managerAuth)
      .values({
        id: 1,
        passwordHash: record.passwordHash,
        passwordSalt: record.passwordSalt,
        createdAt: record.createdAt,
      })
      .onConflictDoNothing({ target: managerAuth.id })
      .returning();
    if (!inserted[0]) return null;
    return {
      passwordHash: inserted[0].passwordHash,
      passwordSalt: inserted[0].passwordSalt,
      createdAt: inserted[0].createdAt,
    };
  } catch (err) {
    throw toDbError('createManagerAuthIfAbsent', err);
  }
}

export async function updateManagerAuthPassword(
  passwordHash: string,
  passwordSalt: string
): Promise<boolean> {
  try {
    const updated = await db
      .update(managerAuth)
      .set({
        passwordHash,
        passwordSalt,
        updatedAt: new Date(),
      })
      .where(eq(managerAuth.id, 1))
      .returning({ id: managerAuth.id });
    return updated.length > 0;
  } catch (err) {
    throw toDbError('updateManagerAuthPassword', err);
  }
}

// ============================================================================
// Game Control
// ============================================================================

export async function getGameControl(): Promise<StoreGameControl> {
  try {
    const rows = await db
      .select()
      .from(gameControl)
      .where(eq(gameControl.id, 1))
      .limit(1);
    const row = rows[0];
    if (!row) {
      return {
        globalLocked: false,
        notice: '',
        updatedAt: new Date().toISOString(),
      };
    }
    return {
      globalLocked: Boolean(row.globalLocked),
      notice: row.notice,
      updatedAt: row.updatedAt,
    };
  } catch (err) {
    throw toDbError('getGameControl', err);
  }
}

export async function saveGameControl(control: StoreGameControl): Promise<StoreGameControl> {
  try {
    await db
      .insert(gameControl)
      .values({
        id: 1,
        globalLocked: Boolean(control.globalLocked),
        notice: control.notice,
        updatedAt: control.updatedAt,
      })
      .onConflictDoUpdate({
        target: gameControl.id,
        set: {
          globalLocked: Boolean(control.globalLocked),
          notice: control.notice,
          updatedAt: control.updatedAt,
        },
      });
    return control;
  } catch (err) {
    throw toDbError('saveGameControl', err);
  }
}

// ============================================================================
// Managed Users & Atomic Balance Transactions
// ============================================================================

export async function listManagedUsers(): Promise<StoreManagedUser[]> {
  try {
    const rows = await db
      .select()
      .from(managedUsers)
      .orderBy(desc(managedUsers.createdAt));
    return rows.map(mapUserRow);
  } catch (err) {
    throw toDbError('listManagedUsers', err);
  }
}

export async function countManagedUsers(): Promise<number> {
  try {
    const rows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(managedUsers);
    return Number(rows[0]?.count ?? 0);
  } catch (err) {
    throw toDbError('countManagedUsers', err);
  }
}

export async function getManagedUserById(userId: string): Promise<StoreManagedUser | null> {
  try {
    const rows = await db
      .select()
      .from(managedUsers)
      .where(eq(managedUsers.id, userId))
      .limit(1);
    return rows[0] ? mapUserRow(rows[0]) : null;
  } catch (err) {
    throw toDbError('getManagedUserById', err);
  }
}

export async function getManagedUserByUsername(
  username: string
): Promise<StoreManagedUser | null> {
  try {
    const norm = normalizeUsername(username);
    const rows = await db
      .select()
      .from(managedUsers)
      .where(eq(managedUsers.username, norm))
      .limit(1);
    return rows[0] ? mapUserRow(rows[0]) : null;
  } catch (err) {
    throw toDbError('getManagedUserByUsername', err);
  }
}

export async function insertManagedUserIfAbsent(
  user: StoreManagedUser,
  openingTx?: StoreAccountTransaction
): Promise<{ inserted: boolean; user: StoreManagedUser | null }> {
  try {
    return await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(managedUsers)
        .values({
          id: user.id,
          username: normalizeUsername(user.username),
          displayName: user.displayName,
          passwordHash: user.passwordHash,
          passwordSalt: user.passwordSalt,
          balance: roundBirr(user.balance),
          status: user.status,
          totalCredited: roundBirr(user.totalCredited),
          totalDeducted: roundBirr(user.totalDeducted),
          totalGameFees: roundBirr(user.totalGameFees),
          totalBetHandled: roundBirr(user.totalBetHandled),
          gamesCount: user.gamesCount,
          createdAt: user.createdAt,
          updatedAt: user.updatedAt,
          lastActiveAt: user.lastActiveAt,
        })
        .onConflictDoNothing({ target: managedUsers.username })
        .returning();

      if (!inserted[0]) {
        return { inserted: false, user: null };
      }

      await tx
        .insert(cartelasMeta)
        .values({
          username: normalizeUsername(user.username),
          initialized: true,
          seedVersion: 0,
          updatedAt: user.createdAt,
        })
        .onConflictDoNothing({ target: cartelasMeta.username });

      if (openingTx && openingTx.amount > 0) {
        await tx
          .insert(accountTransactions)
          .values({
            id: openingTx.id,
            userId: openingTx.userId,
            username: normalizeUsername(openingTx.username),
            type: openingTx.type,
            amount: roundBirr(openingTx.amount),
            balanceAfter: roundBirr(openingTx.balanceAfter),
            note: openingTx.note,
            createdAt: openingTx.createdAt,
          })
          .onConflictDoNothing({ target: accountTransactions.id });
      }

      return { inserted: true, user: mapUserRow(inserted[0]) };
    });
  } catch (err) {
    throw toDbError('insertManagedUserIfAbsent', err);
  }
}

export async function upsertManagedUserForRestore(user: StoreManagedUser): Promise<void> {
  try {
    const norm = normalizeUsername(user.username);
    await db
      .insert(managedUsers)
      .values({
        id: user.id,
        username: norm,
        displayName: user.displayName,
        passwordHash: user.passwordHash,
        passwordSalt: user.passwordSalt,
        balance: roundBirr(user.balance),
        status: user.status === 'blocked' ? 'blocked' : 'active',
        totalCredited: roundBirr(user.totalCredited ?? 0),
        totalDeducted: roundBirr(user.totalDeducted ?? 0),
        totalGameFees: roundBirr(user.totalGameFees ?? 0),
        totalBetHandled: roundBirr(user.totalBetHandled ?? 0),
        gamesCount: Math.max(0, Math.floor(user.gamesCount ?? 0)),
        createdAt: user.createdAt || new Date().toISOString(),
        updatedAt: user.updatedAt || new Date().toISOString(),
        lastActiveAt: user.lastActiveAt ?? null,
      })
      .onConflictDoUpdate({
        target: managedUsers.username,
        set: {
          displayName: user.displayName,
          passwordHash: user.passwordHash,
          passwordSalt: user.passwordSalt,
          balance: roundBirr(user.balance),
          status: user.status === 'blocked' ? 'blocked' : 'active',
          totalCredited: roundBirr(user.totalCredited ?? 0),
          totalDeducted: roundBirr(user.totalDeducted ?? 0),
          totalGameFees: roundBirr(user.totalGameFees ?? 0),
          totalBetHandled: roundBirr(user.totalBetHandled ?? 0),
          gamesCount: Math.max(0, Math.floor(user.gamesCount ?? 0)),
          updatedAt: new Date().toISOString(),
          lastActiveAt: user.lastActiveAt ?? null,
        },
      });
  } catch (err) {
    throw toDbError('upsertManagedUserForRestore', err);
  }
}

export async function touchManagedUserLastActive(userId: string): Promise<StoreManagedUser | null> {
  try {
    const now = new Date().toISOString();
    const updated = await db
      .update(managedUsers)
      .set({ lastActiveAt: now })
      .where(eq(managedUsers.id, userId))
      .returning();
    return updated[0] ? mapUserRow(updated[0]) : null;
  } catch (err) {
    throw toDbError('touchManagedUserLastActive', err);
  }
}

export async function adjustManagedUserBalanceTx(params: {
  userId: string;
  action: 'credit' | 'deduct';
  amount: number;
  note: string;
  txId: string;
}): Promise<
  | { status: 404; error: string }
  | { status: 400; error: string }
  | { status: 200; user: StoreManagedUser; transaction: StoreAccountTransaction }
> {
  try {
    const amount = roundBirr(params.amount);
    return await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(managedUsers)
        .where(eq(managedUsers.id, params.userId))
        .for('update')
        .limit(1);

      const target = rows[0];
      if (!target) {
        return { status: 404 as const, error: 'User not found.' };
      }

      const currentBalance = roundBirr(Number(target.balance));
      if (params.action === 'deduct' && currentBalance < amount) {
        return {
          status: 400 as const,
          error: `Cannot deduct ${amount} Birr. User only has ${currentBalance.toFixed(2)} Birr.`,
        };
      }

      const now = new Date().toISOString();
      const nextBalance =
        params.action === 'credit'
          ? roundBirr(currentBalance + amount)
          : roundBirr(currentBalance - amount);
      const nextCredited =
        params.action === 'credit'
          ? roundBirr(Number(target.totalCredited) + amount)
          : roundBirr(Number(target.totalCredited));
      const nextDeducted =
        params.action === 'deduct'
          ? roundBirr(Number(target.totalDeducted) + amount)
          : roundBirr(Number(target.totalDeducted));

      const updatedRows = await tx
        .update(managedUsers)
        .set({
          balance: nextBalance,
          totalCredited: nextCredited,
          totalDeducted: nextDeducted,
          updatedAt: now,
        })
        .where(eq(managedUsers.id, target.id))
        .returning();

      const txRecord: StoreAccountTransaction = {
        id: params.txId,
        userId: target.id,
        username: target.username,
        type: params.action,
        amount,
        balanceAfter: nextBalance,
        note: params.note || (params.action === 'credit' ? 'Manager top-up' : 'Manager deduction'),
        createdAt: now,
      };

      await tx.insert(accountTransactions).values(txRecord);

      return {
        status: 200 as const,
        user: mapUserRow(updatedRows[0]),
        transaction: txRecord,
      };
    });
  } catch (err) {
    throw toDbError('adjustManagedUserBalanceTx', err);
  }
}

export async function chargeOperatorRoundTx(params: {
  userId: string;
  grossBet: number;
  houseFee: number;
  cardCount: number;
  stakeAmount: number;
  commissionPercent: number;
  txId: string;
}): Promise<
  | { status: 401; error: string }
  | { status: 403; code: 'ACCOUNT_BLOCKED' | 'GAME_LOCKED'; error: string }
  | { status: 402; code: 'INSUFFICIENT_BALANCE'; error: string; user: StoreManagedUser }
  | { status: 200; user: StoreManagedUser; chargedFee: number }
> {
  try {
    const grossBet = roundBirr(params.grossBet);
    const houseFee = roundBirr(params.houseFee);

    return await db.transaction(async (tx) => {
      const [userRows, controlRows] = await Promise.all([
        tx
          .select()
          .from(managedUsers)
          .where(eq(managedUsers.id, params.userId))
          .for('update')
          .limit(1),
        tx.select().from(gameControl).where(eq(gameControl.id, 1)).limit(1),
      ]);

      const target = userRows[0];
      if (!target) {
        return { status: 401 as const, error: 'Account not found.' };
      }

      const mappedUser = mapUserRow(target);
      if (mappedUser.status === 'blocked') {
        return {
          status: 403 as const,
          code: 'ACCOUNT_BLOCKED' as const,
          error: 'Your account is blocked. Contact the Account Manager for permission.',
        };
      }

      const control = controlRows[0];
      if (control?.globalLocked) {
        return {
          status: 403 as const,
          code: 'GAME_LOCKED' as const,
          error: control.notice || 'Game access is currently paused by the Account Manager.',
        };
      }

      if (mappedUser.balance < houseFee) {
        return {
          status: 402 as const,
          code: 'INSUFFICIENT_BALANCE' as const,
          error: `Insufficient balance (${mappedUser.balance.toFixed(2)} Birr available, ${houseFee.toFixed(2)} Birr required). Ask the Account Manager to top up your balance.`,
          user: mappedUser,
        };
      }

      const now = new Date().toISOString();
      const nextBalance = roundBirr(mappedUser.balance - houseFee);
      const updatedRows = await tx
        .update(managedUsers)
        .set({
          balance: nextBalance,
          totalGameFees: roundBirr(mappedUser.totalGameFees + houseFee),
          totalBetHandled: roundBirr(mappedUser.totalBetHandled + grossBet),
          gamesCount: mappedUser.gamesCount + 1,
          lastActiveAt: now,
          updatedAt: now,
        })
        .where(eq(managedUsers.id, target.id))
        .returning();

      if (houseFee > 0) {
        await tx.insert(accountTransactions).values({
          id: params.txId,
          userId: target.id,
          username: target.username,
          type: 'game_fee',
          amount: houseFee,
          balanceAfter: nextBalance,
          note: `Game round (${params.cardCount} cards × ${params.stakeAmount} Br, ${params.commissionPercent}% cut)`,
          createdAt: now,
        });
      }

      return {
        status: 200 as const,
        user: mapUserRow(updatedRows[0]),
        chargedFee: houseFee,
      };
    });
  } catch (err) {
    throw toDbError('chargeOperatorRoundTx', err);
  }
}

export async function updateManagedUserStatus(
  userId: string,
  status: 'active' | 'blocked'
): Promise<StoreManagedUser | null> {
  try {
    const updated = await db
      .update(managedUsers)
      .set({
        status,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(managedUsers.id, userId))
      .returning();
    return updated[0] ? mapUserRow(updated[0]) : null;
  } catch (err) {
    throw toDbError('updateManagedUserStatus', err);
  }
}

export async function updateManagedUserPassword(
  userId: string,
  passwordHash: string,
  passwordSalt: string
): Promise<boolean> {
  try {
    const updated = await db
      .update(managedUsers)
      .set({
        passwordHash,
        passwordSalt,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(managedUsers.id, userId))
      .returning({ id: managedUsers.id });
    return updated.length > 0;
  } catch (err) {
    throw toDbError('updateManagedUserPassword', err);
  }
}

export async function deleteManagedUser(userId: string): Promise<boolean> {
  try {
    const deleted = await db
      .delete(managedUsers)
      .where(eq(managedUsers.id, userId))
      .returning({ id: managedUsers.id });
    return deleted.length > 0;
  } catch (err) {
    throw toDbError('deleteManagedUser', err);
  }
}

// ============================================================================
// Account Transactions
// ============================================================================

export async function listTransactions(limit = MAX_TRANSACTIONS): Promise<StoreAccountTransaction[]> {
  try {
    const rows = await db
      .select()
      .from(accountTransactions)
      .orderBy(desc(accountTransactions.createdAt))
      .limit(limit);
    return rows.map(mapTxRow);
  } catch (err) {
    throw toDbError('listTransactions', err);
  }
}

export async function upsertTransactionsBulk(txs: StoreAccountTransaction[]): Promise<void> {
  if (txs.length === 0) return;
  try {
    const chunkSize = 200;
    for (let i = 0; i < txs.length; i += chunkSize) {
      const chunk = txs.slice(i, i + chunkSize).map((tx) => ({
        id: tx.id,
        userId: tx.userId,
        username: normalizeUsername(tx.username),
        type: tx.type,
        amount: roundBirr(tx.amount),
        balanceAfter: roundBirr(tx.balanceAfter),
        note: tx.note || '',
        createdAt: tx.createdAt,
      }));
      await db
        .insert(accountTransactions)
        .values(chunk)
        .onConflictDoNothing({ target: accountTransactions.id });
    }
  } catch (err) {
    throw toDbError('upsertTransactionsBulk', err);
  }
}

// ============================================================================
// Cartelas, Meta & Deleted Tombstones (Scoped by username)
// ============================================================================

export async function getCartelasMeta(username: string): Promise<StoreCartelasMeta | null> {
  try {
    const norm = normalizeUsername(username);
    const rows = await db
      .select()
      .from(cartelasMeta)
      .where(eq(cartelasMeta.username, norm))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    return {
      initialized: Boolean(row.initialized),
      seedVersion: Number(row.seedVersion),
      updatedAt: row.updatedAt,
    };
  } catch (err) {
    throw toDbError('getCartelasMeta', err);
  }
}

export async function saveCartelasMeta(
  username: string,
  patch: { initialized: boolean; seedVersion?: number }
): Promise<void> {
  try {
    const norm = normalizeUsername(username);
    const now = new Date().toISOString();
    await db
      .insert(cartelasMeta)
      .values({
        username: norm,
        initialized: patch.initialized,
        seedVersion: patch.seedVersion ?? 0,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: cartelasMeta.username,
        set: {
          initialized: patch.initialized,
          ...(patch.seedVersion !== undefined
            ? { seedVersion: sql`GREATEST(${cartelasMeta.seedVersion}, ${patch.seedVersion})` }
            : {}),
          updatedAt: now,
        },
      });
  } catch (err) {
    throw toDbError('saveCartelasMeta', err);
  }
}

export async function listCartelas(username: string): Promise<StoreCartela[]> {
  try {
    const norm = normalizeUsername(username);
    const rows = await db
      .select()
      .from(cartelas)
      .where(eq(cartelas.username, norm))
      .orderBy(asc(cartelas.cardNumber));
    return rows.map(mapCartelaRow);
  } catch (err) {
    throw toDbError('listCartelas', err);
  }
}

export async function getCartelaCountsByUsername(): Promise<Map<string, number>> {
  try {
    const rows = await db
      .select({
        username: cartelas.username,
        count: sql<number>`count(*)::int`,
      })
      .from(cartelas)
      .groupBy(cartelas.username);
    const map = new Map<string, number>();
    for (const row of rows) {
      map.set(row.username, Number(row.count));
    }
    return map;
  } catch (err) {
    throw toDbError('getCartelaCountsByUsername', err);
  }
}

export async function listDeletedCardIds(username: string): Promise<string[]> {
  try {
    const norm = normalizeUsername(username);
    const rows = await db
      .select({ cardId: cartelasDeleted.cardId })
      .from(cartelasDeleted)
      .where(eq(cartelasDeleted.username, norm))
      .orderBy(desc(cartelasDeleted.deletedAt));
    return rows.map((r) => r.cardId);
  } catch (err) {
    throw toDbError('listDeletedCardIds', err);
  }
}

export async function upsertCartelaTx(
  username: string,
  incoming: StoreCartela
): Promise<
  | { status: 200; cartela: StoreCartela; cartelas: StoreCartela[] }
  | { status: 409; error: string; cartelas: StoreCartela[] }
> {
  try {
    const norm = normalizeUsername(username);
    const now = new Date().toISOString();

    return await db.transaction(async (tx) => {
      // Ensure meta row exists and lock it to prevent concurrent duplicate card numbers
      await tx
        .insert(cartelasMeta)
        .values({ username: norm, initialized: true, seedVersion: 0, updatedAt: now })
        .onConflictDoNothing({ target: cartelasMeta.username });
      await tx
        .select({ username: cartelasMeta.username })
        .from(cartelasMeta)
        .where(eq(cartelasMeta.username, norm))
        .for('update');

      const existingRows = await tx
        .select()
        .from(cartelas)
        .where(eq(cartelas.username, norm))
        .orderBy(asc(cartelas.cardNumber));
      const existing = existingRows.map(mapCartelaRow);

      const sameId = existing.find((c) => c.id === incoming.id);
      if (sameId) {
        await tx
          .update(cartelasMeta)
          .set({ initialized: true, updatedAt: now })
          .where(eq(cartelasMeta.username, norm));
        return { status: 200 as const, cartela: sameId, cartelas: existing };
      }

      const duplicateNumber = existing.find((c) => c.cardNumber === incoming.cardNumber);
      if (duplicateNumber) {
        await tx
          .update(cartelasMeta)
          .set({ initialized: true, updatedAt: now })
          .where(eq(cartelasMeta.username, norm));
        return {
          status: 409 as const,
          error: `Cartela #${incoming.cardNumber} already exists in your Card List.`,
          cartelas: existing,
        };
      }

      await tx.insert(cartelas).values({
        username: norm,
        id: incoming.id,
        cardNumber: incoming.cardNumber,
        columns: incoming.columns,
        createdAt: incoming.createdAt,
      });

      await tx
        .delete(cartelasDeleted)
        .where(and(eq(cartelasDeleted.username, norm), eq(cartelasDeleted.cardId, incoming.id)));

      await tx
        .update(cartelasMeta)
        .set({ initialized: true, updatedAt: now })
        .where(eq(cartelasMeta.username, norm));

      const updated = [...existing, incoming].sort((a, b) => a.cardNumber - b.cardNumber);
      return { status: 200 as const, cartela: incoming, cartelas: updated };
    });
  } catch (err) {
    throw toDbError('upsertCartelaTx', err);
  }
}

export async function syncCartelasTx(
  username: string,
  incomingList: StoreCartela[]
): Promise<StoreCartela[]> {
  try {
    const norm = normalizeUsername(username);
    const now = new Date().toISOString();

    return await db.transaction(async (tx) => {
      await tx
        .insert(cartelasMeta)
        .values({ username: norm, initialized: true, seedVersion: 0, updatedAt: now })
        .onConflictDoNothing({ target: cartelasMeta.username });
      await tx
        .select({ username: cartelasMeta.username })
        .from(cartelasMeta)
        .where(eq(cartelasMeta.username, norm))
        .for('update');

      const [existingRows, deletedRows] = await Promise.all([
        tx
          .select()
          .from(cartelas)
          .where(eq(cartelas.username, norm))
          .orderBy(asc(cartelas.cardNumber)),
        tx
          .select({ cardId: cartelasDeleted.cardId })
          .from(cartelasDeleted)
          .where(eq(cartelasDeleted.username, norm)),
      ]);

      const existing = existingRows.map(mapCartelaRow);
      const deletedSet = new Set(deletedRows.map((r) => r.cardId));
      const existingNumbers = new Set(existing.map((c) => c.cardNumber));
      const existingIds = new Set(existing.map((c) => c.id));

      const additions: StoreCartela[] = [];
      for (const card of incomingList) {
        if (
          !deletedSet.has(card.id) &&
          !existingNumbers.has(card.cardNumber) &&
          !existingIds.has(card.id)
        ) {
          existingNumbers.add(card.cardNumber);
          existingIds.add(card.id);
          additions.push(card);
        }
      }

      const chunkSize = 200;
      for (let i = 0; i < additions.length; i += chunkSize) {
        const chunk = additions.slice(i, i + chunkSize).map((c) => ({
          username: norm,
          id: c.id,
          cardNumber: c.cardNumber,
          columns: c.columns,
          createdAt: c.createdAt,
        }));
        await tx.insert(cartelas).values(chunk).onConflictDoNothing();
      }

      await tx
        .update(cartelasMeta)
        .set({ initialized: true, updatedAt: now })
        .where(eq(cartelasMeta.username, norm));

      return [...existing, ...additions].sort((a, b) => a.cardNumber - b.cardNumber);
    });
  } catch (err) {
    throw toDbError('syncCartelasTx', err);
  }
}

export async function deleteCartelaTx(
  username: string,
  targetId: string
): Promise<StoreCartela[]> {
  try {
    const norm = normalizeUsername(username);
    const now = new Date().toISOString();

    return await db.transaction(async (tx) => {
      await tx
        .delete(cartelas)
        .where(and(eq(cartelas.username, norm), eq(cartelas.id, targetId)));

      await tx
        .insert(cartelasDeleted)
        .values({ username: norm, cardId: targetId })
        .onConflictDoNothing();

      await tx
        .insert(cartelasMeta)
        .values({ username: norm, initialized: true, seedVersion: 0, updatedAt: now })
        .onConflictDoUpdate({
          target: cartelasMeta.username,
          set: { initialized: true, updatedAt: now },
        });

      const remaining = await tx
        .select()
        .from(cartelas)
        .where(eq(cartelas.username, norm))
        .orderBy(asc(cartelas.cardNumber));
      return remaining.map(mapCartelaRow);
    });
  } catch (err) {
    throw toDbError('deleteCartelaTx', err);
  }
}

export async function addDeletedCardIds(username: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  try {
    const norm = normalizeUsername(username);
    const chunkSize = 200;
    for (let i = 0; i < ids.length; i += chunkSize) {
      const chunk = ids.slice(i, i + chunkSize).map((cardId) => ({
        username: norm,
        cardId,
      }));
      await db.insert(cartelasDeleted).values(chunk).onConflictDoNothing();
    }
  } catch (err) {
    throw toDbError('addDeletedCardIds', err);
  }
}

export async function upsertCartelasBulk(username: string, cards: StoreCartela[]): Promise<void> {
  if (cards.length === 0) return;
  try {
    const norm = normalizeUsername(username);
    const chunkSize = 200;
    for (let i = 0; i < cards.length; i += chunkSize) {
      const chunk = cards.slice(i, i + chunkSize).map((c) => ({
        username: norm,
        id: c.id,
        cardNumber: c.cardNumber,
        columns: c.columns,
        createdAt: c.createdAt,
      }));
      await db
        .insert(cartelas)
        .values(chunk)
        .onConflictDoUpdate({
          target: [cartelas.username, cartelas.id],
          set: {
            cardNumber: sql`EXCLUDED.card_number`,
            columns: sql`EXCLUDED.columns`,
          },
        });
    }
  } catch (err) {
    throw toDbError('upsertCartelasBulk', err);
  }
}

// ============================================================================
// Game History & Non-Decreasing Daily Ledger (Scoped by username)
// ============================================================================

export async function listGameHistory(
  username: string,
  limit = MAX_HISTORY_ENTRIES
): Promise<StoreGameHistoryEntry[]> {
  try {
    const norm = normalizeUsername(username);
    const rows = await db
      .select()
      .from(gameHistory)
      .where(eq(gameHistory.username, norm))
      .orderBy(desc(gameHistory.playedAt))
      .limit(limit);
    return rows.map(mapHistoryRow);
  } catch (err) {
    throw toDbError('listGameHistory', err);
  }
}

export async function listAllGameHistory(
  limit = MAX_HISTORY_ENTRIES
): Promise<StoreGameHistoryEntry[]> {
  try {
    const rows = await db
      .select()
      .from(gameHistory)
      .orderBy(desc(gameHistory.playedAt))
      .limit(limit);
    return rows.map(mapHistoryRow);
  } catch (err) {
    throw toDbError('listAllGameHistory', err);
  }
}

export async function upsertGameHistoryBulk(
  username: string,
  entries: StoreGameHistoryEntry[]
): Promise<void> {
  if (entries.length === 0) return;
  try {
    const norm = normalizeUsername(username);
    const chunkSize = 200;
    for (let i = 0; i < entries.length; i += chunkSize) {
      const chunk = entries.slice(i, i + chunkSize).map((e) => ({
        username: norm,
        id: e.id,
        operatorUserId: e.operatorUserId ?? null,
        playedAt: e.playedAt,
        cartelaCount: Math.max(0, Math.floor(e.cartelaCount)),
        stakeAmount: roundBirr(Math.max(0, e.stakeAmount)),
        commissionPercent: Math.max(0, Math.min(100, e.commissionPercent)),
        calledCount: Math.max(0, Math.min(75, Math.floor(e.calledCount))),
        winnerCardNumber: e.winnerCardNumber ?? null,
      }));
      await db
        .insert(gameHistory)
        .values(chunk)
        .onConflictDoUpdate({
          target: [gameHistory.username, gameHistory.id],
          set: {
            calledCount: sql`GREATEST(${gameHistory.calledCount}, EXCLUDED.called_count)`,
            winnerCardNumber: sql`COALESCE(${gameHistory.winnerCardNumber}, EXCLUDED.winner_card_number)`,
            operatorUserId: sql`COALESCE(${gameHistory.operatorUserId}, EXCLUDED.operator_user_id)`,
          },
        });
    }
  } catch (err) {
    throw toDbError('upsertGameHistoryBulk', err);
  }
}

export async function updateGameHistoryEntry(
  username: string,
  entryId: string,
  patch: { calledCount?: number; winnerCardNumber?: number | null }
): Promise<StoreGameHistoryEntry | null> {
  try {
    const norm = normalizeUsername(username);
    const updates: Partial<typeof gameHistory.$inferInsert> = {};
    if (patch.calledCount !== undefined) updates.calledCount = patch.calledCount;
    if (patch.winnerCardNumber !== undefined) updates.winnerCardNumber = patch.winnerCardNumber;

    if (Object.keys(updates).length === 0) {
      const existing = await db
        .select()
        .from(gameHistory)
        .where(and(eq(gameHistory.username, norm), eq(gameHistory.id, entryId)))
        .limit(1);
      return existing[0] ? mapHistoryRow(existing[0]) : null;
    }

    const updated = await db
      .update(gameHistory)
      .set(updates)
      .where(and(eq(gameHistory.username, norm), eq(gameHistory.id, entryId)))
      .returning();
    return updated[0] ? mapHistoryRow(updated[0]) : null;
  } catch (err) {
    throw toDbError('updateGameHistoryEntry', err);
  }
}

export async function getDailyLedgerMap(username: string): Promise<StoreDailyLedgerMap> {
  try {
    const norm = normalizeUsername(username);
    const rows = await db
      .select()
      .from(dailyLedger)
      .where(eq(dailyLedger.username, norm));
    const map: StoreDailyLedgerMap = {};
    for (const row of rows) {
      if (row.games > 0) {
        map[row.dateKey] = {
          dateKey: row.dateKey,
          games: Number(row.games),
          playersBet: roundBirr(Number(row.playersBet)),
          playersWon: roundBirr(Number(row.playersWon)),
          houseProfit: roundBirr(Number(row.houseProfit)),
          updatedAt: row.updatedAt,
        };
      }
    }
    return map;
  } catch (err) {
    throw toDbError('getDailyLedgerMap', err);
  }
}

export async function upsertDailyLedgerMonotonicBulk(
  username: string,
  records: StoreDailyLedgerRecord[]
): Promise<void> {
  const valid = records.filter((r) => r.games > 0);
  if (valid.length === 0) return;
  try {
    const norm = normalizeUsername(username);
    const now = new Date().toISOString();
    const chunkSize = 100;
    for (let i = 0; i < valid.length; i += chunkSize) {
      const chunk = valid.slice(i, i + chunkSize).map((r) => ({
        username: norm,
        dateKey: r.dateKey,
        games: Math.floor(r.games),
        playersBet: roundBirr(r.playersBet),
        playersWon: roundBirr(r.playersWon),
        houseProfit: roundBirr(r.houseProfit),
        updatedAt: r.updatedAt || now,
      }));
      await db
        .insert(dailyLedger)
        .values(chunk)
        .onConflictDoUpdate({
          target: [dailyLedger.username, dailyLedger.dateKey],
          set: {
            games: sql`GREATEST(${dailyLedger.games}, EXCLUDED.games)`,
            playersBet: sql`GREATEST(${dailyLedger.playersBet}, EXCLUDED.players_bet)`,
            playersWon: sql`GREATEST(${dailyLedger.playersWon}, EXCLUDED.players_won)`,
            houseProfit: sql`GREATEST(${dailyLedger.houseProfit}, EXCLUDED.house_profit)`,
            updatedAt: sql`EXCLUDED.updated_at`,
          },
        });
    }
  } catch (err) {
    throw toDbError('upsertDailyLedgerMonotonicBulk', err);
  }
}

// ============================================================================
// Settings (Scoped by username, with GLOBAL_SETTINGS_KEY for defaults)
// ============================================================================

export async function getUserSettings(username: string): Promise<StoreSettings | null> {
  try {
    const norm = username === GLOBAL_SETTINGS_KEY ? GLOBAL_SETTINGS_KEY : normalizeUsername(username);
    const rows = await db
      .select()
      .from(userSettings)
      .where(eq(userSettings.username, norm))
      .limit(1);
    const raw = rows[0]?.settings;
    if (!raw || typeof raw !== 'object') return null;
    const out: StoreSettings = {};
    for (const [k, v] of Object.entries(raw)) {
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
        out[k] = v;
      }
    }
    return Object.keys(out).length > 0 ? out : null;
  } catch (err) {
    throw toDbError('getUserSettings', err);
  }
}

export async function getSettingsBatch(usernames: string[]): Promise<Map<string, StoreSettings>> {
  const map = new Map<string, StoreSettings>();
  if (usernames.length === 0) return map;
  try {
    const norms = usernames.map((u) =>
      u === GLOBAL_SETTINGS_KEY ? GLOBAL_SETTINGS_KEY : normalizeUsername(u)
    );
    const rows = await db
      .select()
      .from(userSettings)
      .where(inArray(userSettings.username, norms));
    for (const row of rows) {
      if (row.settings && typeof row.settings === 'object') {
        const out: StoreSettings = {};
        for (const [k, v] of Object.entries(row.settings)) {
          if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
            out[k] = v;
          }
        }
        if (Object.keys(out).length > 0) {
          map.set(row.username, out);
        }
      }
    }
    return map;
  } catch (err) {
    throw toDbError('getSettingsBatch', err);
  }
}

export async function mergeUserSettings(
  username: string,
  patch: StoreSettings
): Promise<StoreSettings> {
  try {
    const norm = username === GLOBAL_SETTINGS_KEY ? GLOBAL_SETTINGS_KEY : normalizeUsername(username);
    const now = new Date().toISOString();
    return await db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(userSettings)
        .where(eq(userSettings.username, norm))
        .limit(1);
      const prev: StoreSettings = {};
      if (existing[0]?.settings && typeof existing[0].settings === 'object') {
        for (const [k, v] of Object.entries(existing[0].settings)) {
          if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
            prev[k] = v;
          }
        }
      }
      const next: StoreSettings = { ...prev, ...patch };
      await tx
        .insert(userSettings)
        .values({ username: norm, settings: next, updatedAt: now })
        .onConflictDoUpdate({
          target: userSettings.username,
          set: { settings: next, updatedAt: now },
        });
      return next;
    });
  } catch (err) {
    throw toDbError('mergeUserSettings', err);
  }
}

// ============================================================================
// Unique 12-Character Mixed Alphanumeric Display User IDs
// ============================================================================

const DISPLAY_USER_ID_REGEX = /^(?=.*[a-z])(?=.*[0-9])[a-z0-9]{12}$/;
const ID_LETTERS = 'abcdefghijklmnopqrstuvwxyz';
const ID_DIGITS = '0123456789';
const ID_ALPHANUM = `${ID_LETTERS}${ID_DIGITS}`;

function generateMixedAlphanumeric12Id(): string {
  const chars: string[] = [];
  // Guarantee a balanced mix of letters and digits (at least 4 of each)
  for (let i = 0; i < 4; i += 1) {
    chars.push(ID_LETTERS[crypto.randomInt(ID_LETTERS.length)]);
  }
  for (let i = 0; i < 4; i += 1) {
    chars.push(ID_DIGITS[crypto.randomInt(ID_DIGITS.length)]);
  }
  for (let i = 0; i < 4; i += 1) {
    chars.push(ID_ALPHANUM[crypto.randomInt(ID_ALPHANUM.length)]);
  }
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

export function isValidDisplayUserId(value: unknown): value is string {
  return typeof value === 'string' && DISPLAY_USER_ID_REGEX.test(value);
}

type DbExecutor = Pick<typeof db, 'select' | 'insert'>;

async function collectTakenUserIds(executor: DbExecutor, excludeUsername?: string): Promise<Set<string>> {
  const taken = new Set<string>();
  const [usersRows, settingsRows] = await Promise.all([
    executor.select({ id: managedUsers.id, username: managedUsers.username }).from(managedUsers),
    executor.select({ username: userSettings.username, settings: userSettings.settings }).from(userSettings),
  ]);
  for (const row of usersRows) {
    if (excludeUsername && normalizeUsername(row.username) === excludeUsername) continue;
    if (typeof row.id === 'string' && row.id) {
      taken.add(row.id.toLowerCase());
    }
  }
  for (const row of settingsRows) {
    if (excludeUsername && normalizeUsername(row.username) === excludeUsername) continue;
    const rawSettings = row.settings;
    if (rawSettings && typeof rawSettings === 'object') {
      const uid = (rawSettings as Record<string, unknown>).userId;
      if (typeof uid === 'string' && uid) {
        taken.add(uid.toLowerCase());
      }
    }
  }
  return taken;
}

export async function allocateUniqueUserId(): Promise<string> {
  try {
    const taken = await collectTakenUserIds(db);
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const candidate = generateMixedAlphanumeric12Id();
      if (!taken.has(candidate)) {
        return candidate;
      }
    }
    throw new Error('Could not allocate a unique 12-character user ID.');
  } catch (err) {
    throw toDbError('allocateUniqueUserId', err);
  }
}

export async function ensureUniqueDisplayUserId(username: string): Promise<string> {
  try {
    const norm = normalizeUsername(username);
    const now = new Date().toISOString();
    return await db.transaction(async (tx) => {
      const [existingRows, taken] = await Promise.all([
        tx.select().from(userSettings).where(eq(userSettings.username, norm)).limit(1),
        collectTakenUserIds(tx, norm),
      ]);
      const prev: StoreSettings = {};
      if (existingRows[0]?.settings && typeof existingRows[0].settings === 'object') {
        for (const [k, v] of Object.entries(existingRows[0].settings)) {
          if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
            prev[k] = v;
          }
        }
      }
      const currentUid = prev.userId;
      if (isValidDisplayUserId(currentUid) && !taken.has(currentUid.toLowerCase())) {
        return currentUid;
      }

      let nextId = '';
      for (let attempt = 0; attempt < 50; attempt += 1) {
        const candidate = generateMixedAlphanumeric12Id();
        if (!taken.has(candidate)) {
          nextId = candidate;
          break;
        }
      }
      if (!nextId) {
        throw new Error('Could not allocate a unique 12-character display user ID.');
      }

      const next: StoreSettings = { ...prev, userId: nextId };
      await tx
        .insert(userSettings)
        .values({ username: norm, settings: next, updatedAt: now })
        .onConflictDoUpdate({
          target: userSettings.username,
          set: { settings: next, updatedAt: now },
        });
      return nextId;
    });
  } catch (err) {
    throw toDbError('ensureUniqueDisplayUserId', err);
  }
}

// ============================================================================
// Manager Lookup & Cross-User Cartela Copy Helpers
// ============================================================================

export async function findManagedUserByIdentifier(
  rawIdentifier: string
): Promise<StoreManagedUser | null> {
  const cleaned = rawIdentifier.trim().toLowerCase();
  if (!cleaned) return null;
  try {
    const [allUsers, allSettings] = await Promise.all([
      db.select().from(managedUsers),
      db.select().from(userSettings),
    ]);

    // 1. Match by unique 12-character display userId stored in user_settings
    for (const row of allSettings) {
      if (row.username === GLOBAL_SETTINGS_KEY) continue;
      const rawSettings = row.settings;
      if (rawSettings && typeof rawSettings === 'object') {
        const uid = (rawSettings as Record<string, unknown>).userId;
        if (typeof uid === 'string' && uid.trim().toLowerCase() === cleaned) {
          const match = allUsers.find(
            (u) => normalizeUsername(u.username) === normalizeUsername(row.username)
          );
          if (match) return mapUserRow(match);
        }
      }
    }

    // 2. Match by managed_users.id (exact case-insensitive)
    const byId = allUsers.find((u) => u.id.toLowerCase() === cleaned);
    if (byId) return mapUserRow(byId);

    // 3. Match by managed_users.username (exact case-insensitive)
    const byUsername = allUsers.find((u) => normalizeUsername(u.username) === cleaned);
    if (byUsername) return mapUserRow(byUsername);

    return null;
  } catch (err) {
    throw toDbError('findManagedUserByIdentifier', err);
  }
}

export async function copyCartelasBetweenUsersTx(
  sourceUsername: string,
  targetUsername: string,
  mode: 'merge' | 'replace' = 'merge'
): Promise<{
  sourceCardCount: number;
  copiedCount: number;
  skippedCount: number;
  totalTargetCards: number;
}> {
  const sourceNorm = normalizeUsername(sourceUsername);
  const targetNorm = normalizeUsername(targetUsername);
  const now = new Date().toISOString();

  try {
    return await db.transaction(async (tx) => {
      const sourceRows = await tx
        .select()
        .from(cartelas)
        .where(eq(cartelas.username, sourceNorm))
        .orderBy(asc(cartelas.cardNumber));

      // Ensure target meta row exists and lock it to serialize concurrent writes
      await tx
        .insert(cartelasMeta)
        .values({ username: targetNorm, initialized: true, seedVersion: 0, updatedAt: now })
        .onConflictDoNothing({ target: cartelasMeta.username });
      await tx
        .select({ username: cartelasMeta.username })
        .from(cartelasMeta)
        .where(eq(cartelasMeta.username, targetNorm))
        .for('update');

      let existingTargetNumbers = new Set<number>();
      if (mode === 'replace') {
        await tx.delete(cartelas).where(eq(cartelas.username, targetNorm));
        await tx.delete(cartelasDeleted).where(eq(cartelasDeleted.username, targetNorm));
      } else {
        const targetRows = await tx
          .select({ cardNumber: cartelas.cardNumber })
          .from(cartelas)
          .where(eq(cartelas.username, targetNorm));
        existingTargetNumbers = new Set(targetRows.map((r) => r.cardNumber));
      }

      const toInsert: Array<{
        username: string;
        id: string;
        cardNumber: number;
        columns: [number[], number[], number[], number[], number[]];
        createdAt: string;
      }> = [];
      let skippedCount = 0;

      for (const row of sourceRows) {
        if (mode === 'merge' && existingTargetNumbers.has(row.cardNumber)) {
          skippedCount += 1;
          continue;
        }
        existingTargetNumbers.add(row.cardNumber);
        toInsert.push({
          username: targetNorm,
          id: `copy-${Date.now()}-${row.cardNumber}-${crypto.randomBytes(3).toString('hex')}`,
          cardNumber: row.cardNumber,
          columns: row.columns,
          createdAt: now,
        });
      }

      const CHUNK_SIZE = 200;
      for (let i = 0; i < toInsert.length; i += CHUNK_SIZE) {
        await tx.insert(cartelas).values(toInsert.slice(i, i + CHUNK_SIZE));
      }

      await tx
        .update(cartelasMeta)
        .set({ initialized: true, updatedAt: now })
        .where(eq(cartelasMeta.username, targetNorm));

      return {
        sourceCardCount: sourceRows.length,
        copiedCount: toInsert.length,
        skippedCount,
        totalTargetCards: existingTargetNumbers.size,
      };
    });
  } catch (err) {
    throw toDbError('copyCartelasBetweenUsersTx', err);
  }
}



import { DailyLedgerMap, DailyLedgerRecord, GameHistoryEntry } from '../types/bingo';
import { AccountTransaction, GameControlState, SafeManagedUser } from '../types/manager';

export interface CloudOperatorAccount extends SafeManagedUser {
  passwordHash?: string;
}

export async function createOrEnsureOperatorInCloud(): Promise<CloudOperatorAccount | null> {
  return null;
}

export async function fetchOperatorFromCloud(): Promise<CloudOperatorAccount | null> {
  return null;
}

export async function adjustBalanceInCloud(): Promise<CloudOperatorAccount | null> {
  return null;
}

export async function chargeRoundInCloud(): Promise<{
  ok: boolean;
  code?: string;
  error?: string;
  user?: CloudOperatorAccount;
}> {
  return { ok: false, code: 'NOT_FOUND', error: 'Offline mode' };
}

export async function updateOperatorFieldsInCloud(): Promise<void> {}

export async function deleteOperatorInCloud(): Promise<void> {}

export async function saveGameConfigInCloud(): Promise<void> {}

export function subscribeGameConfigInCloud(
  _callback: (config: GameControlState) => void
): () => void {
  return () => {};
}

export function subscribeAllOperatorsInCloud(
  _callback: (ops: CloudOperatorAccount[]) => void,
  _onError?: (err: unknown) => void
): () => void {
  return () => {};
}

export function subscribeAssignedOperatorsInCloud(
  _email: string,
  _callback: (ops: CloudOperatorAccount[]) => void,
  _onError?: (err: unknown) => void
): () => void {
  return () => {};
}

export function subscribeOperatorInCloud(
  _username: string,
  _callback: (op: CloudOperatorAccount | null) => void,
  _onError?: (err: unknown) => void
): () => void {
  return () => {};
}

export async function fetchOperatorTransactionsFromCloud(): Promise<AccountTransaction[]> {
  return [];
}

export async function fetchOperatorLedgerFromCloud(): Promise<{
  history: GameHistoryEntry[];
  dailyLedger: DailyLedgerMap;
}> {
  return { history: [], dailyLedger: {} };
}

export async function saveHistoryEntryToCloud(
  _username: string,
  _entry: GameHistoryEntry
): Promise<void> {}

export async function upsertDailyLedgerToCloud(
  _username: string,
  _record: DailyLedgerRecord
): Promise<void> {}

export async function syncLocalUsersToCloud(): Promise<number> {
  return 0;
}

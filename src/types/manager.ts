export type UserAccountStatus = 'active' | 'blocked';

export interface SafeManagedUser {
  id: string;
  displayUserId?: string;
  username: string;
  displayName: string;
  ownerEmail?: string;
  balance: number;
  status: UserAccountStatus;
  totalCredited: number;
  totalDeducted: number;
  totalGameFees: number;
  totalBetHandled: number;
  gamesCount: number;
  cardsCount?: number;
  createdAt: string;
  updatedAt: string;
  lastActiveAt: string | null;
}

export interface AccountTransaction {
  id: string;
  userId: string;
  username: string;
  type: 'credit' | 'deduct' | 'game_fee';
  amount: number;
  balanceAfter: number;
  note: string;
  createdAt: string;
}

export interface GameControlState {
  globalLocked: boolean;
  notice: string;
  updatedAt: string;
}

export interface ManagerSummary {
  totalUsers: number;
  activeUsers: number;
  blockedUsers: number;
  totalBalance: number;
  totalCredited: number;
  totalDeducted: number;
  totalGameFees: number;
  totalGames: number;
  totalPlayersBet: number;
  totalHouseProfit: number;
}

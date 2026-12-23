export type MenuOptionId =
  | 'dashboard'
  | 'play-bingo'
  | 'add-card'
  | 'card-list'
  | 'setting';

export type BoardTheme = 'Classic White' | 'Black' | 'Keno';

export type CartelaDisplayOption = 'Cartela Card' | 'Print Ticket';

export type WinnerTypeId =
  | '1-pattern'
  | '1-pattern-diamond'
  | '1-pattern-small-cross'
  | 'enhanced-1-pattern'
  | '2-pattern'
  | '3-pattern'
  | '4-pattern'
  | '5-pattern'
  | '6-pattern'
  | '7-pattern'
  | '8-pattern'
  | 't-pattern'
  | 'x-pattern'
  | 'square-pattern'
  | 'full-house'
  | 'c-pattern'
  | 'l-pattern'
  | 'm-pattern'
  | 'w-pattern'
  | 'n-pattern'
  | 'z-pattern'
  | 'new-1-pattern';

export interface CartelaCard {
  id: string;
  cardNumber: number;
  // 5 columns (B, I, N, G, O), each with 5 rows. Center cell (col 2, row 2) is 0 for FREE.
  columns: [number[], number[], number[], number[], number[]];
  createdAt: string;
}

export interface AppSettings {
  brandName: string;
  userId: string;
  commissionPercent: number;
  stakeAmount: number;
  autoCallEnabled: boolean;
  callIntervalSeconds: number;
  soundEnabled: boolean;
  realtimeCollection: boolean;
  rememberSelection: boolean;
  hideWinAmount: boolean;
  winnerType: WinnerTypeId;
  cartelaOption: CartelaDisplayOption;
  showBonusNumberInput: boolean;
  evenOddPlay: boolean;
  theme: BoardTheme;
}

export interface GameHistoryEntry {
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

export interface DailyLedgerRecord {
  dateKey: string; // YYYY-MM-DD in local time
  games: number;
  playersBet: number;
  playersWon: number;
  houseProfit: number;
  updatedAt?: string;
}

export type DailyLedgerMap = Record<string, DailyLedgerRecord>;

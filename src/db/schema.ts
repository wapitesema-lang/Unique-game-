import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

// Linked Firebase Auth accounts (used for optional Google-protected SQL endpoints)
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

// Single-row manager password credentials (id = 1)
export const managerAuth = pgTable('manager_auth', {
  id: integer('id').primaryKey(),
  passwordHash: text('password_hash').notNull(),
  passwordSalt: text('password_salt').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Operator accounts and persistent Birr balances
export const managedUsers = pgTable('managed_users', {
  id: text('id').primaryKey(),
  username: text('username').notNull().unique(),
  displayName: text('display_name').notNull(),
  passwordHash: text('password_hash').notNull(),
  passwordSalt: text('password_salt').notNull(),
  balance: doublePrecision('balance').notNull().default(0),
  status: text('status').notNull().default('active'),
  totalCredited: doublePrecision('total_credited').notNull().default(0),
  totalDeducted: doublePrecision('total_deducted').notNull().default(0),
  totalGameFees: doublePrecision('total_game_fees').notNull().default(0),
  totalBetHandled: doublePrecision('total_bet_handled').notNull().default(0),
  gamesCount: integer('games_count').notNull().default(0),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
  lastActiveAt: text('last_active_at'),
});

// Immutable financial transaction ledger
export const accountTransactions = pgTable('account_transactions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  username: text('username').notNull(),
  type: text('type').notNull(),
  amount: doublePrecision('amount').notNull(),
  balanceAfter: doublePrecision('balance_after').notNull(),
  note: text('note').notNull().default(''),
  createdAt: text('created_at').notNull(),
});

// Single-row global game lock and notice (id = 1)
export const gameControl = pgTable('game_control', {
  id: integer('id').primaryKey(),
  globalLocked: boolean('global_locked').notNull().default(false),
  notice: text('notice').notNull().default(''),
  updatedAt: text('updated_at').notNull(),
});

// Saved cartelas per operator username
export const cartelas = pgTable(
  'cartelas',
  {
    username: text('username').notNull(),
    id: text('id').notNull(),
    cardNumber: integer('card_number').notNull(),
    columns: jsonb('columns').$type<[number[], number[], number[], number[], number[]]>().notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.username, table.id] })]
);

// Per-operator cartela initialization & seed version tracking
export const cartelasMeta = pgTable('cartelas_meta', {
  username: text('username').primaryKey(),
  initialized: boolean('initialized').notNull().default(false),
  seedVersion: integer('seed_version').notNull().default(0),
  updatedAt: text('updated_at').notNull(),
});

// Per-operator deleted cartela tombstones so deleted cards never return
export const cartelasDeleted = pgTable(
  'cartelas_deleted',
  {
    username: text('username').notNull(),
    cardId: text('card_id').notNull(),
    deletedAt: timestamp('deleted_at').defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.username, table.cardId] })]
);

// Persistent game round history per operator username
export const gameHistory = pgTable(
  'game_history',
  {
    username: text('username').notNull(),
    id: text('id').notNull(),
    operatorUserId: text('operator_user_id'),
    playedAt: text('played_at').notNull(),
    cartelaCount: integer('cartela_count').notNull().default(0),
    stakeAmount: doublePrecision('stake_amount').notNull().default(0),
    commissionPercent: doublePrecision('commission_percent').notNull().default(0),
    calledCount: integer('called_count').notNull().default(0),
    winnerCardNumber: integer('winner_card_number'),
  },
  (table) => [primaryKey({ columns: [table.username, table.id] })]
);

// Permanent non-decreasing daily accounting ledger per operator username and dateKey
export const dailyLedger = pgTable(
  'daily_ledger',
  {
    username: text('username').notNull(),
    dateKey: text('date_key').notNull(),
    games: integer('games').notNull().default(0),
    playersBet: doublePrecision('players_bet').notNull().default(0),
    playersWon: doublePrecision('players_won').notNull().default(0),
    houseProfit: doublePrecision('house_profit').notNull().default(0),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.username, table.dateKey] })]
);

// Per-operator settings JSON store
export const userSettings = pgTable('user_settings', {
  username: text('username').primaryKey(),
  settings: jsonb('settings').$type<Record<string, unknown>>().notNull(),
  updatedAt: text('updated_at').notNull(),
});

// Persistent server key/value store (e.g. session signing secret)
export const appSecrets = pgTable('app_secrets', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

process.env.VERCEL = process.env.VERCEL || '1';
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// server.ts
import "dotenv/config";
import crypto2 from "crypto";
import express from "express";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";

// src/lib/zipBuilder.ts
import zlib from "node:zlib";
var CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 3988292384 ^ c >>> 1 : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();
function crc32(buf) {
  let crc = 4294967295;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 255] ^ crc >>> 8;
  }
  return (crc ^ 4294967295) >>> 0;
}
function toDosDateTime(date) {
  const year = Math.max(1980, date.getFullYear());
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);
  const dosTime = hours << 11 | minutes << 5 | seconds;
  const dosDate = year - 1980 << 9 | month << 5 | day;
  return { dosTime, dosDate };
}
function buildZipBuffer(entries, now = /* @__PURE__ */ new Date()) {
  const { dosTime, dosDate } = toDosDateTime(now);
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const entry of entries) {
    const safeName = entry.name.replace(/\\/g, "/").replace(/^\/+/, "");
    const nameBuf = Buffer.from(safeName, "utf-8");
    const rawBuf = Buffer.isBuffer(entry.content) ? entry.content : Buffer.from(entry.content, "utf-8");
    const compressed = zlib.deflateRawSync(rawBuf, { level: 6 });
    const checksum = crc32(rawBuf);
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(67324752, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(2048, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);
    localParts.push(localHeader, nameBuf, compressed);
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(33639248, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(2048, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(rawBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);
    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }
  const centralDirBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(101010256, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...localParts, centralDirBuf, eocd]);
}

// src/db/bingoStore.ts
import crypto from "node:crypto";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";

// src/db/index.ts
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

// src/db/schema.ts
var schema_exports = {};
__export(schema_exports, {
  accountTransactions: () => accountTransactions,
  appSecrets: () => appSecrets,
  cartelas: () => cartelas,
  cartelasDeleted: () => cartelasDeleted,
  cartelasMeta: () => cartelasMeta,
  dailyLedger: () => dailyLedger,
  gameControl: () => gameControl,
  gameHistory: () => gameHistory,
  managedUsers: () => managedUsers,
  managerAuth: () => managerAuth,
  userSettings: () => userSettings,
  users: () => users
});
import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp
} from "drizzle-orm/pg-core";
var users = pgTable("users", {
  id: serial("id").primaryKey(),
  uid: text("uid").notNull().unique(),
  email: text("email").notNull(),
  createdAt: timestamp("created_at").defaultNow()
});
var managerAuth = pgTable("manager_auth", {
  id: integer("id").primaryKey(),
  passwordHash: text("password_hash").notNull(),
  passwordSalt: text("password_salt").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var managedUsers = pgTable("managed_users", {
  id: text("id").primaryKey(),
  username: text("username").notNull().unique(),
  displayName: text("display_name").notNull(),
  passwordHash: text("password_hash").notNull(),
  passwordSalt: text("password_salt").notNull(),
  balance: doublePrecision("balance").notNull().default(0),
  status: text("status").notNull().default("active"),
  totalCredited: doublePrecision("total_credited").notNull().default(0),
  totalDeducted: doublePrecision("total_deducted").notNull().default(0),
  totalGameFees: doublePrecision("total_game_fees").notNull().default(0),
  totalBetHandled: doublePrecision("total_bet_handled").notNull().default(0),
  gamesCount: integer("games_count").notNull().default(0),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
  lastActiveAt: text("last_active_at")
});
var accountTransactions = pgTable("account_transactions", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  username: text("username").notNull(),
  type: text("type").notNull(),
  amount: doublePrecision("amount").notNull(),
  balanceAfter: doublePrecision("balance_after").notNull(),
  note: text("note").notNull().default(""),
  createdAt: text("created_at").notNull()
});
var gameControl = pgTable("game_control", {
  id: integer("id").primaryKey(),
  globalLocked: boolean("global_locked").notNull().default(false),
  notice: text("notice").notNull().default(""),
  updatedAt: text("updated_at").notNull()
});
var cartelas = pgTable(
  "cartelas",
  {
    username: text("username").notNull(),
    id: text("id").notNull(),
    cardNumber: integer("card_number").notNull(),
    columns: jsonb("columns").$type().notNull(),
    createdAt: text("created_at").notNull()
  },
  (table) => [primaryKey({ columns: [table.username, table.id] })]
);
var cartelasMeta = pgTable("cartelas_meta", {
  username: text("username").primaryKey(),
  initialized: boolean("initialized").notNull().default(false),
  seedVersion: integer("seed_version").notNull().default(0),
  updatedAt: text("updated_at").notNull()
});
var cartelasDeleted = pgTable(
  "cartelas_deleted",
  {
    username: text("username").notNull(),
    cardId: text("card_id").notNull(),
    deletedAt: timestamp("deleted_at").defaultNow().notNull()
  },
  (table) => [primaryKey({ columns: [table.username, table.cardId] })]
);
var gameHistory = pgTable(
  "game_history",
  {
    username: text("username").notNull(),
    id: text("id").notNull(),
    operatorUserId: text("operator_user_id"),
    playedAt: text("played_at").notNull(),
    cartelaCount: integer("cartela_count").notNull().default(0),
    stakeAmount: doublePrecision("stake_amount").notNull().default(0),
    commissionPercent: doublePrecision("commission_percent").notNull().default(0),
    calledCount: integer("called_count").notNull().default(0),
    winnerCardNumber: integer("winner_card_number")
  },
  (table) => [primaryKey({ columns: [table.username, table.id] })]
);
var dailyLedger = pgTable(
  "daily_ledger",
  {
    username: text("username").notNull(),
    dateKey: text("date_key").notNull(),
    games: integer("games").notNull().default(0),
    playersBet: doublePrecision("players_bet").notNull().default(0),
    playersWon: doublePrecision("players_won").notNull().default(0),
    houseProfit: doublePrecision("house_profit").notNull().default(0),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [primaryKey({ columns: [table.username, table.dateKey] })]
);
var userSettings = pgTable("user_settings", {
  username: text("username").primaryKey(),
  settings: jsonb("settings").$type().notNull(),
  updatedAt: text("updated_at").notNull()
});
var appSecrets = pgTable("app_secrets", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});

// src/db/index.ts
function getPoolConfig() {
  const connectionString = process.env["DATABASE_URL"]?.trim();
  const sslMode = process.env["SQL_SSL"]?.trim().toLowerCase();
  const max = process.env["VERCEL"] ? 5 : 10;
  if (connectionString) {
    return {
      connectionString,
      ssl: sslMode === "false" ? void 0 : { rejectUnauthorized: false },
      max,
      connectionTimeoutMillis: 15e3
    };
  }
  return {
    host: process.env["SQL_HOST"],
    user: process.env["SQL_USER"],
    password: process.env["SQL_PASSWORD"],
    database: process.env["SQL_DB_NAME"],
    ...sslMode === "true" ? { ssl: { rejectUnauthorized: false } } : {},
    max,
    connectionTimeoutMillis: 15e3
  };
}
var createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(getPoolConfig());
    global._postgresPool.on("error", (err) => {
      console.error("Unexpected error on idle SQL pool client:", err);
    });
  }
  return global._postgresPool;
};
var pool = createPool();
var db = drizzle(pool, { schema: schema_exports });

// src/db/bingoStore.ts
var GLOBAL_SETTINGS_KEY = "__global__";
var MAX_HISTORY_ENTRIES = 25e3;
var MAX_TRANSACTIONS = 5e3;
function roundBirr(val) {
  return Math.round(val * 100) / 100;
}
function normalizeUsername(username) {
  return username.trim().toLowerCase();
}
function toDbError(context, error) {
  console.error(`[bingoStore] ${context} failed:`, error);
  return new Error("Database operation failed. Please try again later.", { cause: error });
}
function mapUserRow(row) {
  return {
    id: row.id,
    username: row.username,
    displayName: row.displayName,
    passwordHash: row.passwordHash,
    passwordSalt: row.passwordSalt,
    balance: roundBirr(Number(row.balance)),
    status: row.status === "blocked" ? "blocked" : "active",
    totalCredited: roundBirr(Number(row.totalCredited)),
    totalDeducted: roundBirr(Number(row.totalDeducted)),
    totalGameFees: roundBirr(Number(row.totalGameFees)),
    totalBetHandled: roundBirr(Number(row.totalBetHandled)),
    gamesCount: Number(row.gamesCount),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    lastActiveAt: row.lastActiveAt ?? null
  };
}
function mapTxRow(row) {
  const txType = row.type === "credit" || row.type === "deduct" || row.type === "game_fee" ? row.type : "credit";
  return {
    id: row.id,
    userId: row.userId,
    username: row.username,
    type: txType,
    amount: roundBirr(Number(row.amount)),
    balanceAfter: roundBirr(Number(row.balanceAfter)),
    note: row.note,
    createdAt: row.createdAt
  };
}
function mapCartelaRow(row) {
  return {
    id: row.id,
    cardNumber: Number(row.cardNumber),
    columns: row.columns,
    createdAt: row.createdAt
  };
}
function mapHistoryRow(row) {
  return {
    id: row.id,
    playedAt: row.playedAt,
    cartelaCount: Number(row.cartelaCount),
    stakeAmount: roundBirr(Number(row.stakeAmount)),
    commissionPercent: Number(row.commissionPercent),
    calledCount: Number(row.calledCount),
    winnerCardNumber: row.winnerCardNumber === null ? null : Number(row.winnerCardNumber),
    username: row.username,
    operatorUserId: row.operatorUserId ?? void 0
  };
}
async function getOrCreateAppSecret(key, candidateValue) {
  try {
    const existing = await db.select({ value: appSecrets.value }).from(appSecrets).where(eq(appSecrets.key, key)).limit(1);
    if (existing[0]?.value) {
      return existing[0].value;
    }
    await db.insert(appSecrets).values({ key, value: candidateValue }).onConflictDoNothing({ target: appSecrets.key });
    const after = await db.select({ value: appSecrets.value }).from(appSecrets).where(eq(appSecrets.key, key)).limit(1);
    return after[0]?.value || candidateValue;
  } catch (err) {
    throw toDbError("getOrCreateAppSecret", err);
  }
}
async function getAppSecret(key) {
  try {
    const rows = await db.select({ value: appSecrets.value }).from(appSecrets).where(eq(appSecrets.key, key)).limit(1);
    return rows[0]?.value ?? null;
  } catch (err) {
    throw toDbError("getAppSecret", err);
  }
}
async function setAppSecret(key, value) {
  try {
    await db.insert(appSecrets).values({ key, value, updatedAt: /* @__PURE__ */ new Date() }).onConflictDoUpdate({
      target: appSecrets.key,
      set: { value, updatedAt: /* @__PURE__ */ new Date() }
    });
  } catch (err) {
    throw toDbError("setAppSecret", err);
  }
}
async function getManagerAuth() {
  try {
    const rows = await db.select().from(managerAuth).where(eq(managerAuth.id, 1)).limit(1);
    const row = rows[0];
    if (!row) return null;
    return {
      passwordHash: row.passwordHash,
      passwordSalt: row.passwordSalt,
      createdAt: row.createdAt
    };
  } catch (err) {
    throw toDbError("getManagerAuth", err);
  }
}
async function createManagerAuthIfAbsent(record) {
  try {
    const inserted = await db.insert(managerAuth).values({
      id: 1,
      passwordHash: record.passwordHash,
      passwordSalt: record.passwordSalt,
      createdAt: record.createdAt
    }).onConflictDoNothing({ target: managerAuth.id }).returning();
    if (!inserted[0]) return null;
    return {
      passwordHash: inserted[0].passwordHash,
      passwordSalt: inserted[0].passwordSalt,
      createdAt: inserted[0].createdAt
    };
  } catch (err) {
    throw toDbError("createManagerAuthIfAbsent", err);
  }
}
async function updateManagerAuthPassword(passwordHash, passwordSalt) {
  try {
    const updated = await db.update(managerAuth).set({
      passwordHash,
      passwordSalt,
      updatedAt: /* @__PURE__ */ new Date()
    }).where(eq(managerAuth.id, 1)).returning({ id: managerAuth.id });
    return updated.length > 0;
  } catch (err) {
    throw toDbError("updateManagerAuthPassword", err);
  }
}
async function getGameControl() {
  try {
    const rows = await db.select().from(gameControl).where(eq(gameControl.id, 1)).limit(1);
    const row = rows[0];
    if (!row) {
      return {
        globalLocked: false,
        notice: "",
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
    }
    return {
      globalLocked: Boolean(row.globalLocked),
      notice: row.notice,
      updatedAt: row.updatedAt
    };
  } catch (err) {
    throw toDbError("getGameControl", err);
  }
}
async function saveGameControl(control) {
  try {
    await db.insert(gameControl).values({
      id: 1,
      globalLocked: Boolean(control.globalLocked),
      notice: control.notice,
      updatedAt: control.updatedAt
    }).onConflictDoUpdate({
      target: gameControl.id,
      set: {
        globalLocked: Boolean(control.globalLocked),
        notice: control.notice,
        updatedAt: control.updatedAt
      }
    });
    return control;
  } catch (err) {
    throw toDbError("saveGameControl", err);
  }
}
async function listManagedUsers() {
  try {
    const rows = await db.select().from(managedUsers).orderBy(desc(managedUsers.createdAt));
    return rows.map(mapUserRow);
  } catch (err) {
    throw toDbError("listManagedUsers", err);
  }
}
async function countManagedUsers() {
  try {
    const rows = await db.select({ count: sql`count(*)::int` }).from(managedUsers);
    return Number(rows[0]?.count ?? 0);
  } catch (err) {
    throw toDbError("countManagedUsers", err);
  }
}
async function getManagedUserById(userId) {
  try {
    const rows = await db.select().from(managedUsers).where(eq(managedUsers.id, userId)).limit(1);
    return rows[0] ? mapUserRow(rows[0]) : null;
  } catch (err) {
    throw toDbError("getManagedUserById", err);
  }
}
async function getManagedUserByUsername(username) {
  try {
    const norm = normalizeUsername(username);
    const rows = await db.select().from(managedUsers).where(eq(managedUsers.username, norm)).limit(1);
    return rows[0] ? mapUserRow(rows[0]) : null;
  } catch (err) {
    throw toDbError("getManagedUserByUsername", err);
  }
}
async function insertManagedUserIfAbsent(user, openingTx) {
  try {
    return await db.transaction(async (tx) => {
      const inserted = await tx.insert(managedUsers).values({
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
        lastActiveAt: user.lastActiveAt
      }).onConflictDoNothing({ target: managedUsers.username }).returning();
      if (!inserted[0]) {
        return { inserted: false, user: null };
      }
      await tx.insert(cartelasMeta).values({
        username: normalizeUsername(user.username),
        initialized: true,
        seedVersion: 0,
        updatedAt: user.createdAt
      }).onConflictDoNothing({ target: cartelasMeta.username });
      if (openingTx && openingTx.amount > 0) {
        await tx.insert(accountTransactions).values({
          id: openingTx.id,
          userId: openingTx.userId,
          username: normalizeUsername(openingTx.username),
          type: openingTx.type,
          amount: roundBirr(openingTx.amount),
          balanceAfter: roundBirr(openingTx.balanceAfter),
          note: openingTx.note,
          createdAt: openingTx.createdAt
        }).onConflictDoNothing({ target: accountTransactions.id });
      }
      return { inserted: true, user: mapUserRow(inserted[0]) };
    });
  } catch (err) {
    throw toDbError("insertManagedUserIfAbsent", err);
  }
}
async function upsertManagedUserForRestore(user) {
  try {
    const norm = normalizeUsername(user.username);
    await db.insert(managedUsers).values({
      id: user.id,
      username: norm,
      displayName: user.displayName,
      passwordHash: user.passwordHash,
      passwordSalt: user.passwordSalt,
      balance: roundBirr(user.balance),
      status: user.status === "blocked" ? "blocked" : "active",
      totalCredited: roundBirr(user.totalCredited ?? 0),
      totalDeducted: roundBirr(user.totalDeducted ?? 0),
      totalGameFees: roundBirr(user.totalGameFees ?? 0),
      totalBetHandled: roundBirr(user.totalBetHandled ?? 0),
      gamesCount: Math.max(0, Math.floor(user.gamesCount ?? 0)),
      createdAt: user.createdAt || (/* @__PURE__ */ new Date()).toISOString(),
      updatedAt: user.updatedAt || (/* @__PURE__ */ new Date()).toISOString(),
      lastActiveAt: user.lastActiveAt ?? null
    }).onConflictDoUpdate({
      target: managedUsers.username,
      set: {
        displayName: user.displayName,
        passwordHash: user.passwordHash,
        passwordSalt: user.passwordSalt,
        balance: roundBirr(user.balance),
        status: user.status === "blocked" ? "blocked" : "active",
        totalCredited: roundBirr(user.totalCredited ?? 0),
        totalDeducted: roundBirr(user.totalDeducted ?? 0),
        totalGameFees: roundBirr(user.totalGameFees ?? 0),
        totalBetHandled: roundBirr(user.totalBetHandled ?? 0),
        gamesCount: Math.max(0, Math.floor(user.gamesCount ?? 0)),
        updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
        lastActiveAt: user.lastActiveAt ?? null
      }
    });
  } catch (err) {
    throw toDbError("upsertManagedUserForRestore", err);
  }
}
async function touchManagedUserLastActive(userId) {
  try {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const updated = await db.update(managedUsers).set({ lastActiveAt: now }).where(eq(managedUsers.id, userId)).returning();
    return updated[0] ? mapUserRow(updated[0]) : null;
  } catch (err) {
    throw toDbError("touchManagedUserLastActive", err);
  }
}
async function adjustManagedUserBalanceTx(params) {
  try {
    const amount = roundBirr(params.amount);
    return await db.transaction(async (tx) => {
      const rows = await tx.select().from(managedUsers).where(eq(managedUsers.id, params.userId)).for("update").limit(1);
      const target = rows[0];
      if (!target) {
        return { status: 404, error: "User not found." };
      }
      const currentBalance = roundBirr(Number(target.balance));
      if (params.action === "deduct" && currentBalance < amount) {
        return {
          status: 400,
          error: `Cannot deduct ${amount} Birr. User only has ${currentBalance.toFixed(2)} Birr.`
        };
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const nextBalance = params.action === "credit" ? roundBirr(currentBalance + amount) : roundBirr(currentBalance - amount);
      const nextCredited = params.action === "credit" ? roundBirr(Number(target.totalCredited) + amount) : roundBirr(Number(target.totalCredited));
      const nextDeducted = params.action === "deduct" ? roundBirr(Number(target.totalDeducted) + amount) : roundBirr(Number(target.totalDeducted));
      const updatedRows = await tx.update(managedUsers).set({
        balance: nextBalance,
        totalCredited: nextCredited,
        totalDeducted: nextDeducted,
        updatedAt: now
      }).where(eq(managedUsers.id, target.id)).returning();
      const txRecord = {
        id: params.txId,
        userId: target.id,
        username: target.username,
        type: params.action,
        amount,
        balanceAfter: nextBalance,
        note: params.note || (params.action === "credit" ? "Manager top-up" : "Manager deduction"),
        createdAt: now
      };
      await tx.insert(accountTransactions).values(txRecord);
      return {
        status: 200,
        user: mapUserRow(updatedRows[0]),
        transaction: txRecord
      };
    });
  } catch (err) {
    throw toDbError("adjustManagedUserBalanceTx", err);
  }
}
async function chargeOperatorRoundTx(params) {
  try {
    const grossBet = roundBirr(params.grossBet);
    const houseFee = roundBirr(params.houseFee);
    return await db.transaction(async (tx) => {
      const [userRows, controlRows] = await Promise.all([
        tx.select().from(managedUsers).where(eq(managedUsers.id, params.userId)).for("update").limit(1),
        tx.select().from(gameControl).where(eq(gameControl.id, 1)).limit(1)
      ]);
      const target = userRows[0];
      if (!target) {
        return { status: 401, error: "Account not found." };
      }
      const mappedUser = mapUserRow(target);
      if (mappedUser.status === "blocked") {
        return {
          status: 403,
          code: "ACCOUNT_BLOCKED",
          error: "Your account is blocked. Contact the Account Manager for permission."
        };
      }
      const control = controlRows[0];
      if (control?.globalLocked) {
        return {
          status: 403,
          code: "GAME_LOCKED",
          error: control.notice || "Game access is currently paused by the Account Manager."
        };
      }
      if (mappedUser.balance < houseFee) {
        return {
          status: 402,
          code: "INSUFFICIENT_BALANCE",
          error: `Insufficient balance (${mappedUser.balance.toFixed(2)} Birr available, ${houseFee.toFixed(2)} Birr required). Ask the Account Manager to top up your balance.`,
          user: mappedUser
        };
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const nextBalance = roundBirr(mappedUser.balance - houseFee);
      const updatedRows = await tx.update(managedUsers).set({
        balance: nextBalance,
        totalGameFees: roundBirr(mappedUser.totalGameFees + houseFee),
        totalBetHandled: roundBirr(mappedUser.totalBetHandled + grossBet),
        gamesCount: mappedUser.gamesCount + 1,
        lastActiveAt: now,
        updatedAt: now
      }).where(eq(managedUsers.id, target.id)).returning();
      if (houseFee > 0) {
        await tx.insert(accountTransactions).values({
          id: params.txId,
          userId: target.id,
          username: target.username,
          type: "game_fee",
          amount: houseFee,
          balanceAfter: nextBalance,
          note: `Game round (${params.cardCount} cards \xD7 ${params.stakeAmount} Br, ${params.commissionPercent}% cut)`,
          createdAt: now
        });
      }
      return {
        status: 200,
        user: mapUserRow(updatedRows[0]),
        chargedFee: houseFee
      };
    });
  } catch (err) {
    throw toDbError("chargeOperatorRoundTx", err);
  }
}
async function updateManagedUserStatus(userId, status) {
  try {
    const updated = await db.update(managedUsers).set({
      status,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    }).where(eq(managedUsers.id, userId)).returning();
    return updated[0] ? mapUserRow(updated[0]) : null;
  } catch (err) {
    throw toDbError("updateManagedUserStatus", err);
  }
}
async function updateManagedUserPassword(userId, passwordHash, passwordSalt) {
  try {
    const updated = await db.update(managedUsers).set({
      passwordHash,
      passwordSalt,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    }).where(eq(managedUsers.id, userId)).returning({ id: managedUsers.id });
    return updated.length > 0;
  } catch (err) {
    throw toDbError("updateManagedUserPassword", err);
  }
}
async function deleteManagedUser(userId) {
  try {
    const deleted = await db.delete(managedUsers).where(eq(managedUsers.id, userId)).returning({ id: managedUsers.id });
    return deleted.length > 0;
  } catch (err) {
    throw toDbError("deleteManagedUser", err);
  }
}
async function listTransactions(limit = MAX_TRANSACTIONS) {
  try {
    const rows = await db.select().from(accountTransactions).orderBy(desc(accountTransactions.createdAt)).limit(limit);
    return rows.map(mapTxRow);
  } catch (err) {
    throw toDbError("listTransactions", err);
  }
}
async function upsertTransactionsBulk(txs) {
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
        note: tx.note || "",
        createdAt: tx.createdAt
      }));
      await db.insert(accountTransactions).values(chunk).onConflictDoNothing({ target: accountTransactions.id });
    }
  } catch (err) {
    throw toDbError("upsertTransactionsBulk", err);
  }
}
async function getCartelasMeta(username) {
  try {
    const norm = normalizeUsername(username);
    const rows = await db.select().from(cartelasMeta).where(eq(cartelasMeta.username, norm)).limit(1);
    const row = rows[0];
    if (!row) return null;
    return {
      initialized: Boolean(row.initialized),
      seedVersion: Number(row.seedVersion),
      updatedAt: row.updatedAt
    };
  } catch (err) {
    throw toDbError("getCartelasMeta", err);
  }
}
async function saveCartelasMeta(username, patch) {
  try {
    const norm = normalizeUsername(username);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    await db.insert(cartelasMeta).values({
      username: norm,
      initialized: patch.initialized,
      seedVersion: patch.seedVersion ?? 0,
      updatedAt: now
    }).onConflictDoUpdate({
      target: cartelasMeta.username,
      set: {
        initialized: patch.initialized,
        ...patch.seedVersion !== void 0 ? { seedVersion: sql`GREATEST(${cartelasMeta.seedVersion}, ${patch.seedVersion})` } : {},
        updatedAt: now
      }
    });
  } catch (err) {
    throw toDbError("saveCartelasMeta", err);
  }
}
async function listCartelas(username) {
  try {
    const norm = normalizeUsername(username);
    const rows = await db.select().from(cartelas).where(eq(cartelas.username, norm)).orderBy(asc(cartelas.cardNumber));
    return rows.map(mapCartelaRow);
  } catch (err) {
    throw toDbError("listCartelas", err);
  }
}
async function getCartelaCountsByUsername() {
  try {
    const rows = await db.select({
      username: cartelas.username,
      count: sql`count(*)::int`
    }).from(cartelas).groupBy(cartelas.username);
    const map = /* @__PURE__ */ new Map();
    for (const row of rows) {
      map.set(row.username, Number(row.count));
    }
    return map;
  } catch (err) {
    throw toDbError("getCartelaCountsByUsername", err);
  }
}
async function listDeletedCardIds(username) {
  try {
    const norm = normalizeUsername(username);
    const rows = await db.select({ cardId: cartelasDeleted.cardId }).from(cartelasDeleted).where(eq(cartelasDeleted.username, norm)).orderBy(desc(cartelasDeleted.deletedAt));
    return rows.map((r) => r.cardId);
  } catch (err) {
    throw toDbError("listDeletedCardIds", err);
  }
}
async function upsertCartelaTx(username, incoming) {
  try {
    const norm = normalizeUsername(username);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    return await db.transaction(async (tx) => {
      await tx.insert(cartelasMeta).values({ username: norm, initialized: true, seedVersion: 0, updatedAt: now }).onConflictDoNothing({ target: cartelasMeta.username });
      await tx.select({ username: cartelasMeta.username }).from(cartelasMeta).where(eq(cartelasMeta.username, norm)).for("update");
      const existingRows = await tx.select().from(cartelas).where(eq(cartelas.username, norm)).orderBy(asc(cartelas.cardNumber));
      const existing = existingRows.map(mapCartelaRow);
      const sameId = existing.find((c) => c.id === incoming.id);
      if (sameId) {
        await tx.update(cartelasMeta).set({ initialized: true, updatedAt: now }).where(eq(cartelasMeta.username, norm));
        return { status: 200, cartela: sameId, cartelas: existing };
      }
      const duplicateNumber = existing.find((c) => c.cardNumber === incoming.cardNumber);
      if (duplicateNumber) {
        await tx.update(cartelasMeta).set({ initialized: true, updatedAt: now }).where(eq(cartelasMeta.username, norm));
        return {
          status: 409,
          error: `Cartela #${incoming.cardNumber} already exists in your Card List.`,
          cartelas: existing
        };
      }
      await tx.insert(cartelas).values({
        username: norm,
        id: incoming.id,
        cardNumber: incoming.cardNumber,
        columns: incoming.columns,
        createdAt: incoming.createdAt
      });
      await tx.delete(cartelasDeleted).where(and(eq(cartelasDeleted.username, norm), eq(cartelasDeleted.cardId, incoming.id)));
      await tx.update(cartelasMeta).set({ initialized: true, updatedAt: now }).where(eq(cartelasMeta.username, norm));
      const updated = [...existing, incoming].sort((a, b) => a.cardNumber - b.cardNumber);
      return { status: 200, cartela: incoming, cartelas: updated };
    });
  } catch (err) {
    throw toDbError("upsertCartelaTx", err);
  }
}
async function syncCartelasTx(username, incomingList) {
  try {
    const norm = normalizeUsername(username);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    return await db.transaction(async (tx) => {
      await tx.insert(cartelasMeta).values({ username: norm, initialized: true, seedVersion: 0, updatedAt: now }).onConflictDoNothing({ target: cartelasMeta.username });
      await tx.select({ username: cartelasMeta.username }).from(cartelasMeta).where(eq(cartelasMeta.username, norm)).for("update");
      const [existingRows, deletedRows] = await Promise.all([
        tx.select().from(cartelas).where(eq(cartelas.username, norm)).orderBy(asc(cartelas.cardNumber)),
        tx.select({ cardId: cartelasDeleted.cardId }).from(cartelasDeleted).where(eq(cartelasDeleted.username, norm))
      ]);
      const existing = existingRows.map(mapCartelaRow);
      const deletedSet = new Set(deletedRows.map((r) => r.cardId));
      const existingNumbers = new Set(existing.map((c) => c.cardNumber));
      const existingIds = new Set(existing.map((c) => c.id));
      const additions = [];
      for (const card of incomingList) {
        if (!deletedSet.has(card.id) && !existingNumbers.has(card.cardNumber) && !existingIds.has(card.id)) {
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
          createdAt: c.createdAt
        }));
        await tx.insert(cartelas).values(chunk).onConflictDoNothing();
      }
      await tx.update(cartelasMeta).set({ initialized: true, updatedAt: now }).where(eq(cartelasMeta.username, norm));
      return [...existing, ...additions].sort((a, b) => a.cardNumber - b.cardNumber);
    });
  } catch (err) {
    throw toDbError("syncCartelasTx", err);
  }
}
async function deleteCartelaTx(username, targetId) {
  try {
    const norm = normalizeUsername(username);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    return await db.transaction(async (tx) => {
      await tx.delete(cartelas).where(and(eq(cartelas.username, norm), eq(cartelas.id, targetId)));
      await tx.insert(cartelasDeleted).values({ username: norm, cardId: targetId }).onConflictDoNothing();
      await tx.insert(cartelasMeta).values({ username: norm, initialized: true, seedVersion: 0, updatedAt: now }).onConflictDoUpdate({
        target: cartelasMeta.username,
        set: { initialized: true, updatedAt: now }
      });
      const remaining = await tx.select().from(cartelas).where(eq(cartelas.username, norm)).orderBy(asc(cartelas.cardNumber));
      return remaining.map(mapCartelaRow);
    });
  } catch (err) {
    throw toDbError("deleteCartelaTx", err);
  }
}
async function addDeletedCardIds(username, ids) {
  if (ids.length === 0) return;
  try {
    const norm = normalizeUsername(username);
    const chunkSize = 200;
    for (let i = 0; i < ids.length; i += chunkSize) {
      const chunk = ids.slice(i, i + chunkSize).map((cardId) => ({
        username: norm,
        cardId
      }));
      await db.insert(cartelasDeleted).values(chunk).onConflictDoNothing();
    }
  } catch (err) {
    throw toDbError("addDeletedCardIds", err);
  }
}
async function upsertCartelasBulk(username, cards) {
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
        createdAt: c.createdAt
      }));
      await db.insert(cartelas).values(chunk).onConflictDoUpdate({
        target: [cartelas.username, cartelas.id],
        set: {
          cardNumber: sql`EXCLUDED.card_number`,
          columns: sql`EXCLUDED.columns`
        }
      });
    }
  } catch (err) {
    throw toDbError("upsertCartelasBulk", err);
  }
}
async function listGameHistory(username, limit = MAX_HISTORY_ENTRIES) {
  try {
    const norm = normalizeUsername(username);
    const rows = await db.select().from(gameHistory).where(eq(gameHistory.username, norm)).orderBy(desc(gameHistory.playedAt)).limit(limit);
    return rows.map(mapHistoryRow);
  } catch (err) {
    throw toDbError("listGameHistory", err);
  }
}
async function listAllGameHistory(limit = MAX_HISTORY_ENTRIES) {
  try {
    const rows = await db.select().from(gameHistory).orderBy(desc(gameHistory.playedAt)).limit(limit);
    return rows.map(mapHistoryRow);
  } catch (err) {
    throw toDbError("listAllGameHistory", err);
  }
}
async function upsertGameHistoryBulk(username, entries) {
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
        winnerCardNumber: e.winnerCardNumber ?? null
      }));
      await db.insert(gameHistory).values(chunk).onConflictDoUpdate({
        target: [gameHistory.username, gameHistory.id],
        set: {
          calledCount: sql`GREATEST(${gameHistory.calledCount}, EXCLUDED.called_count)`,
          winnerCardNumber: sql`COALESCE(${gameHistory.winnerCardNumber}, EXCLUDED.winner_card_number)`,
          operatorUserId: sql`COALESCE(${gameHistory.operatorUserId}, EXCLUDED.operator_user_id)`
        }
      });
    }
  } catch (err) {
    throw toDbError("upsertGameHistoryBulk", err);
  }
}
async function updateGameHistoryEntry(username, entryId, patch) {
  try {
    const norm = normalizeUsername(username);
    const updates = {};
    if (patch.calledCount !== void 0) updates.calledCount = patch.calledCount;
    if (patch.winnerCardNumber !== void 0) updates.winnerCardNumber = patch.winnerCardNumber;
    if (Object.keys(updates).length === 0) {
      const existing = await db.select().from(gameHistory).where(and(eq(gameHistory.username, norm), eq(gameHistory.id, entryId))).limit(1);
      return existing[0] ? mapHistoryRow(existing[0]) : null;
    }
    const updated = await db.update(gameHistory).set(updates).where(and(eq(gameHistory.username, norm), eq(gameHistory.id, entryId))).returning();
    return updated[0] ? mapHistoryRow(updated[0]) : null;
  } catch (err) {
    throw toDbError("updateGameHistoryEntry", err);
  }
}
async function getDailyLedgerMap(username) {
  try {
    const norm = normalizeUsername(username);
    const rows = await db.select().from(dailyLedger).where(eq(dailyLedger.username, norm));
    const map = {};
    for (const row of rows) {
      if (row.games > 0) {
        map[row.dateKey] = {
          dateKey: row.dateKey,
          games: Number(row.games),
          playersBet: roundBirr(Number(row.playersBet)),
          playersWon: roundBirr(Number(row.playersWon)),
          houseProfit: roundBirr(Number(row.houseProfit)),
          updatedAt: row.updatedAt
        };
      }
    }
    return map;
  } catch (err) {
    throw toDbError("getDailyLedgerMap", err);
  }
}
async function upsertDailyLedgerMonotonicBulk(username, records) {
  const valid = records.filter((r) => r.games > 0);
  if (valid.length === 0) return;
  try {
    const norm = normalizeUsername(username);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const chunkSize = 100;
    for (let i = 0; i < valid.length; i += chunkSize) {
      const chunk = valid.slice(i, i + chunkSize).map((r) => ({
        username: norm,
        dateKey: r.dateKey,
        games: Math.floor(r.games),
        playersBet: roundBirr(r.playersBet),
        playersWon: roundBirr(r.playersWon),
        houseProfit: roundBirr(r.houseProfit),
        updatedAt: r.updatedAt || now
      }));
      await db.insert(dailyLedger).values(chunk).onConflictDoUpdate({
        target: [dailyLedger.username, dailyLedger.dateKey],
        set: {
          games: sql`GREATEST(${dailyLedger.games}, EXCLUDED.games)`,
          playersBet: sql`GREATEST(${dailyLedger.playersBet}, EXCLUDED.players_bet)`,
          playersWon: sql`GREATEST(${dailyLedger.playersWon}, EXCLUDED.players_won)`,
          houseProfit: sql`GREATEST(${dailyLedger.houseProfit}, EXCLUDED.house_profit)`,
          updatedAt: sql`EXCLUDED.updated_at`
        }
      });
    }
  } catch (err) {
    throw toDbError("upsertDailyLedgerMonotonicBulk", err);
  }
}
async function getUserSettings(username) {
  try {
    const norm = username === GLOBAL_SETTINGS_KEY ? GLOBAL_SETTINGS_KEY : normalizeUsername(username);
    const rows = await db.select().from(userSettings).where(eq(userSettings.username, norm)).limit(1);
    const raw = rows[0]?.settings;
    if (!raw || typeof raw !== "object") return null;
    const out = {};
    for (const [k, v] of Object.entries(raw)) {
      if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
        out[k] = v;
      }
    }
    return Object.keys(out).length > 0 ? out : null;
  } catch (err) {
    throw toDbError("getUserSettings", err);
  }
}
async function getSettingsBatch(usernames) {
  const map = /* @__PURE__ */ new Map();
  if (usernames.length === 0) return map;
  try {
    const norms = usernames.map(
      (u) => u === GLOBAL_SETTINGS_KEY ? GLOBAL_SETTINGS_KEY : normalizeUsername(u)
    );
    const rows = await db.select().from(userSettings).where(inArray(userSettings.username, norms));
    for (const row of rows) {
      if (row.settings && typeof row.settings === "object") {
        const out = {};
        for (const [k, v] of Object.entries(row.settings)) {
          if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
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
    throw toDbError("getSettingsBatch", err);
  }
}
async function mergeUserSettings(username, patch) {
  try {
    const norm = username === GLOBAL_SETTINGS_KEY ? GLOBAL_SETTINGS_KEY : normalizeUsername(username);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    return await db.transaction(async (tx) => {
      const existing = await tx.select().from(userSettings).where(eq(userSettings.username, norm)).limit(1);
      const prev = {};
      if (existing[0]?.settings && typeof existing[0].settings === "object") {
        for (const [k, v] of Object.entries(existing[0].settings)) {
          if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
            prev[k] = v;
          }
        }
      }
      const next = { ...prev, ...patch };
      await tx.insert(userSettings).values({ username: norm, settings: next, updatedAt: now }).onConflictDoUpdate({
        target: userSettings.username,
        set: { settings: next, updatedAt: now }
      });
      return next;
    });
  } catch (err) {
    throw toDbError("mergeUserSettings", err);
  }
}
var DISPLAY_USER_ID_REGEX = /^(?=.*[a-z])(?=.*[0-9])[a-z0-9]{12}$/;
var ID_LETTERS = "abcdefghijklmnopqrstuvwxyz";
var ID_DIGITS = "0123456789";
var ID_ALPHANUM = `${ID_LETTERS}${ID_DIGITS}`;
function generateMixedAlphanumeric12Id() {
  const chars = [];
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
  return chars.join("");
}
function isValidDisplayUserId(value) {
  return typeof value === "string" && DISPLAY_USER_ID_REGEX.test(value);
}
async function collectTakenUserIds(executor, excludeUsername) {
  const taken = /* @__PURE__ */ new Set();
  const [usersRows, settingsRows] = await Promise.all([
    executor.select({ id: managedUsers.id, username: managedUsers.username }).from(managedUsers),
    executor.select({ username: userSettings.username, settings: userSettings.settings }).from(userSettings)
  ]);
  for (const row of usersRows) {
    if (excludeUsername && normalizeUsername(row.username) === excludeUsername) continue;
    if (typeof row.id === "string" && row.id) {
      taken.add(row.id.toLowerCase());
    }
  }
  for (const row of settingsRows) {
    if (excludeUsername && normalizeUsername(row.username) === excludeUsername) continue;
    const rawSettings = row.settings;
    if (rawSettings && typeof rawSettings === "object") {
      const uid = rawSettings.userId;
      if (typeof uid === "string" && uid) {
        taken.add(uid.toLowerCase());
      }
    }
  }
  return taken;
}
async function allocateUniqueUserId() {
  try {
    const taken = await collectTakenUserIds(db);
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const candidate = generateMixedAlphanumeric12Id();
      if (!taken.has(candidate)) {
        return candidate;
      }
    }
    throw new Error("Could not allocate a unique 12-character user ID.");
  } catch (err) {
    throw toDbError("allocateUniqueUserId", err);
  }
}
async function ensureUniqueDisplayUserId(username) {
  try {
    const norm = normalizeUsername(username);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    return await db.transaction(async (tx) => {
      const [existingRows, taken] = await Promise.all([
        tx.select().from(userSettings).where(eq(userSettings.username, norm)).limit(1),
        collectTakenUserIds(tx, norm)
      ]);
      const prev = {};
      if (existingRows[0]?.settings && typeof existingRows[0].settings === "object") {
        for (const [k, v] of Object.entries(existingRows[0].settings)) {
          if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
            prev[k] = v;
          }
        }
      }
      const currentUid = prev.userId;
      if (isValidDisplayUserId(currentUid) && !taken.has(currentUid.toLowerCase())) {
        return currentUid;
      }
      let nextId = "";
      for (let attempt = 0; attempt < 50; attempt += 1) {
        const candidate = generateMixedAlphanumeric12Id();
        if (!taken.has(candidate)) {
          nextId = candidate;
          break;
        }
      }
      if (!nextId) {
        throw new Error("Could not allocate a unique 12-character display user ID.");
      }
      const next = { ...prev, userId: nextId };
      await tx.insert(userSettings).values({ username: norm, settings: next, updatedAt: now }).onConflictDoUpdate({
        target: userSettings.username,
        set: { settings: next, updatedAt: now }
      });
      return nextId;
    });
  } catch (err) {
    throw toDbError("ensureUniqueDisplayUserId", err);
  }
}
async function findManagedUserByIdentifier(rawIdentifier) {
  const cleaned = rawIdentifier.trim().toLowerCase();
  if (!cleaned) return null;
  try {
    const [allUsers, allSettings] = await Promise.all([
      db.select().from(managedUsers),
      db.select().from(userSettings)
    ]);
    for (const row of allSettings) {
      if (row.username === GLOBAL_SETTINGS_KEY) continue;
      const rawSettings = row.settings;
      if (rawSettings && typeof rawSettings === "object") {
        const uid = rawSettings.userId;
        if (typeof uid === "string" && uid.trim().toLowerCase() === cleaned) {
          const match = allUsers.find(
            (u) => normalizeUsername(u.username) === normalizeUsername(row.username)
          );
          if (match) return mapUserRow(match);
        }
      }
    }
    const byId = allUsers.find((u) => u.id.toLowerCase() === cleaned);
    if (byId) return mapUserRow(byId);
    const byUsername = allUsers.find((u) => normalizeUsername(u.username) === cleaned);
    if (byUsername) return mapUserRow(byUsername);
    return null;
  } catch (err) {
    throw toDbError("findManagedUserByIdentifier", err);
  }
}
async function copyCartelasBetweenUsersTx(sourceUsername, targetUsername, mode = "merge") {
  const sourceNorm = normalizeUsername(sourceUsername);
  const targetNorm = normalizeUsername(targetUsername);
  const now = (/* @__PURE__ */ new Date()).toISOString();
  try {
    return await db.transaction(async (tx) => {
      const sourceRows = await tx.select().from(cartelas).where(eq(cartelas.username, sourceNorm)).orderBy(asc(cartelas.cardNumber));
      await tx.insert(cartelasMeta).values({ username: targetNorm, initialized: true, seedVersion: 0, updatedAt: now }).onConflictDoNothing({ target: cartelasMeta.username });
      await tx.select({ username: cartelasMeta.username }).from(cartelasMeta).where(eq(cartelasMeta.username, targetNorm)).for("update");
      let existingTargetNumbers = /* @__PURE__ */ new Set();
      if (mode === "replace") {
        await tx.delete(cartelas).where(eq(cartelas.username, targetNorm));
        await tx.delete(cartelasDeleted).where(eq(cartelasDeleted.username, targetNorm));
      } else {
        const targetRows = await tx.select({ cardNumber: cartelas.cardNumber }).from(cartelas).where(eq(cartelas.username, targetNorm));
        existingTargetNumbers = new Set(targetRows.map((r) => r.cardNumber));
      }
      const toInsert = [];
      let skippedCount = 0;
      for (const row of sourceRows) {
        if (mode === "merge" && existingTargetNumbers.has(row.cardNumber)) {
          skippedCount += 1;
          continue;
        }
        existingTargetNumbers.add(row.cardNumber);
        toInsert.push({
          username: targetNorm,
          id: `copy-${Date.now()}-${row.cardNumber}-${crypto.randomBytes(3).toString("hex")}`,
          cardNumber: row.cardNumber,
          columns: row.columns,
          createdAt: now
        });
      }
      const CHUNK_SIZE = 200;
      for (let i = 0; i < toInsert.length; i += CHUNK_SIZE) {
        await tx.insert(cartelas).values(toInsert.slice(i, i + CHUNK_SIZE));
      }
      await tx.update(cartelasMeta).set({ initialized: true, updatedAt: now }).where(eq(cartelasMeta.username, targetNorm));
      return {
        sourceCardCount: sourceRows.length,
        copiedCount: toInsert.length,
        skippedCount,
        totalTargetCards: existingTargetNumbers.size
      };
    });
  } catch (err) {
    throw toDbError("copyCartelasBetweenUsersTx", err);
  }
}

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
var PROJECT_ROOT = process.env.VERCEL ? process.cwd() : __dirname;
var PORT = Number(process.env.PORT) || 3e3;
var DATA_DIR = path.resolve(PROJECT_ROOT, "data");
var USER_DATA_ROOT = path.resolve(DATA_DIR, "user-data");
var USERS_FILE = path.join(DATA_DIR, "users.json");
var SKY_SEED_CARTELAS_FILE = path.resolve(PROJECT_ROOT, "sky-cartelas-seed.json");
var MAX_DELETED_TOMBSTONES = 5e3;
var OPERATOR_COOKIE_NAME = "sky1_op_session";
var sessionSecret = process.env.SESSION_SECRET?.trim() || "";
var SESSION_TTL_MS = 1e3 * 60 * 60 * 24 * 7;
var SKY_SEED_VERSION = 8;
var SKY_SEED_SECRET_KEY = "sky_seed_v8_done";
var SESSION_SECRET_KEY = "session_secret";
function isValidCartela(input) {
  if (!input || typeof input !== "object") return false;
  const obj = input;
  if (typeof obj.id !== "string" || !obj.id.trim() || obj.id.length > 120) return false;
  if (typeof obj.cardNumber !== "number" || !Number.isInteger(obj.cardNumber) || obj.cardNumber <= 0 || obj.cardNumber > 1e6) {
    return false;
  }
  if (!Array.isArray(obj.columns) || obj.columns.length !== 5) return false;
  for (const col of obj.columns) {
    if (!Array.isArray(col) || col.length !== 5 || col.some((n) => typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > 75)) {
      return false;
    }
  }
  return typeof obj.createdAt === "string" && obj.createdAt.length <= 80;
}
function isValidHistoryEntry(input) {
  if (!input || typeof input !== "object") return false;
  const obj = input;
  if (typeof obj.id !== "string" || !obj.id.trim() || obj.id.length > 120) return false;
  if (typeof obj.playedAt !== "string" || Number.isNaN(Date.parse(obj.playedAt))) return false;
  if (typeof obj.cartelaCount !== "number" || !Number.isInteger(obj.cartelaCount) || obj.cartelaCount < 0 || obj.cartelaCount > 1e4) {
    return false;
  }
  if (typeof obj.stakeAmount !== "number" || !Number.isFinite(obj.stakeAmount) || obj.stakeAmount < 0 || obj.stakeAmount > 1e6) {
    return false;
  }
  if (typeof obj.commissionPercent !== "number" || !Number.isFinite(obj.commissionPercent) || obj.commissionPercent < 0 || obj.commissionPercent > 100) {
    return false;
  }
  if (typeof obj.calledCount !== "number" || !Number.isInteger(obj.calledCount) || obj.calledCount < 0 || obj.calledCount > 75) {
    return false;
  }
  if (obj.winnerCardNumber !== null && (typeof obj.winnerCardNumber !== "number" || !Number.isInteger(obj.winnerCardNumber) || obj.winnerCardNumber <= 0)) {
    return false;
  }
  return true;
}
function sanitizeSettingsPatch(input) {
  if (!input || typeof input !== "object") return {};
  const obj = input;
  const out = {};
  if (typeof obj.brandName === "string" && obj.brandName.trim().length > 0 && obj.brandName.length <= 40) {
    out.brandName = obj.brandName.trim();
  }
  if (typeof obj.userId === "string" && /^[a-zA-Z0-9_-]{3,80}$/i.test(obj.userId)) {
    out.userId = obj.userId;
  }
  if (typeof obj.commissionPercent === "number" && Number.isFinite(obj.commissionPercent) && obj.commissionPercent >= 0 && obj.commissionPercent <= 100) {
    out.commissionPercent = obj.commissionPercent;
  }
  if (typeof obj.stakeAmount === "number" && Number.isFinite(obj.stakeAmount) && obj.stakeAmount >= 0 && obj.stakeAmount <= 1e6) {
    out.stakeAmount = obj.stakeAmount;
  }
  if (typeof obj.autoCallEnabled === "boolean") out.autoCallEnabled = obj.autoCallEnabled;
  if (typeof obj.callIntervalSeconds === "number" && Number.isFinite(obj.callIntervalSeconds) && obj.callIntervalSeconds >= 1 && obj.callIntervalSeconds <= 60) {
    out.callIntervalSeconds = obj.callIntervalSeconds;
  }
  if (typeof obj.soundEnabled === "boolean") out.soundEnabled = obj.soundEnabled;
  if (typeof obj.realtimeCollection === "boolean") out.realtimeCollection = obj.realtimeCollection;
  if (typeof obj.rememberSelection === "boolean") out.rememberSelection = obj.rememberSelection;
  if (typeof obj.hideWinAmount === "boolean") out.hideWinAmount = obj.hideWinAmount;
  if (typeof obj.winnerType === "string" && obj.winnerType.length > 0 && obj.winnerType.length <= 40) {
    out.winnerType = obj.winnerType;
  }
  if (obj.cartelaOption === "Cartela Card" || obj.cartelaOption === "Print Ticket") {
    out.cartelaOption = obj.cartelaOption;
  }
  if (typeof obj.showBonusNumberInput === "boolean") out.showBonusNumberInput = obj.showBonusNumberInput;
  if (typeof obj.evenOddPlay === "boolean") out.evenOddPlay = obj.evenOddPlay;
  if (obj.theme === "Classic White" || obj.theme === "Black" || obj.theme === "Keno") {
    out.theme = obj.theme;
  }
  return out;
}
async function readJsonFile(filePath, fallback) {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}
function resolveUserDataFile(userId, filename) {
  if (!/^[a-zA-Z0-9_-]{3,80}$/.test(userId)) {
    throw new Error("Invalid user namespace.");
  }
  const userDir = path.resolve(USER_DATA_ROOT, userId);
  if (!userDir.startsWith(USER_DATA_ROOT + path.sep)) {
    throw new Error("User directory escaped confinement.");
  }
  const targetFile = path.resolve(userDir, filename);
  if (!targetFile.startsWith(userDir + path.sep)) {
    throw new Error("Target file escaped confinement.");
  }
  return targetFile;
}
async function readCartelasSeedFromDisk(filePath) {
  const parsed = await readJsonFile(filePath, []);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(isValidCartela);
}
function isValidDateKey(key) {
  return /^\d{4}-\d{2}-\d{2}$/.test(key);
}
function sanitizeDailyLedgerRecord(raw, fallbackKey) {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw;
  const dateKey = typeof obj.dateKey === "string" ? obj.dateKey : fallbackKey;
  if (!dateKey || !isValidDateKey(dateKey)) return null;
  const games = Number(obj.games);
  const playersBet = Number(obj.playersBet);
  const playersWon = Number(obj.playersWon);
  const houseProfit = Number(obj.houseProfit);
  if (!Number.isFinite(games) || games < 0 || !Number.isFinite(playersBet) || playersBet < 0 || !Number.isFinite(playersWon) || playersWon < 0 || !Number.isFinite(houseProfit) || houseProfit < 0) {
    return null;
  }
  return {
    dateKey,
    games: Math.floor(games),
    playersBet: roundBirr2(playersBet),
    playersWon: roundBirr2(playersWon),
    houseProfit: roundBirr2(houseProfit),
    updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : void 0
  };
}
function sanitizeDailyLedgerMap(raw) {
  if (!raw || typeof raw !== "object") return {};
  const out = {};
  for (const [key, val] of Object.entries(raw)) {
    const rec = sanitizeDailyLedgerRecord(val, key);
    if (rec && rec.games > 0) {
      out[rec.dateKey] = rec;
    }
  }
  return out;
}
function computeServerDailyLedger(history) {
  const out = {};
  for (const entry of history) {
    const d = new Date(entry.playedAt);
    if (Number.isNaN(d.getTime())) continue;
    const dateKey = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(
      d.getUTCDate()
    ).padStart(2, "0")}`;
    const bet = roundBirr2(entry.cartelaCount * entry.stakeAmount);
    const house = roundBirr2(bet * (entry.commissionPercent / 100));
    const won = Math.max(0, roundBirr2(bet - house));
    const prev = out[dateKey] ?? {
      dateKey,
      games: 0,
      playersBet: 0,
      playersWon: 0,
      houseProfit: 0,
      updatedAt: entry.playedAt
    };
    out[dateKey] = {
      dateKey,
      games: prev.games + 1,
      playersBet: roundBirr2(prev.playersBet + bet),
      playersWon: roundBirr2(prev.playersWon + won),
      houseProfit: roundBirr2(prev.houseProfit + house),
      updatedAt: !prev.updatedAt || Date.parse(entry.playedAt) >= Date.parse(prev.updatedAt) ? entry.playedAt : prev.updatedAt
    };
  }
  return out;
}
async function readAndMergeUserLedgerFromDb(username) {
  const [history, storedLedger] = await Promise.all([
    listGameHistory(username, MAX_HISTORY_ENTRIES),
    getDailyLedgerMap(username)
  ]);
  const dailyLedger2 = Object.keys(storedLedger).length > 0 ? storedLedger : computeServerDailyLedger(history);
  return { history, dailyLedger: dailyLedger2 };
}
function roundBirr2(val) {
  return Math.round(val * 100) / 100;
}
function hashPassword(password, salt) {
  const finalSalt = salt || crypto2.randomBytes(16).toString("hex");
  const hash = crypto2.scryptSync(password, finalSalt, 64).toString("hex");
  return { hash, salt: finalSalt };
}
function verifyScryptPassword(password, expectedHash, salt) {
  try {
    const derived = crypto2.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHash, "hex");
    if (derived.length !== expected.length) return false;
    return crypto2.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}
function signSessionToken(payload) {
  const now = Date.now();
  const fullPayload = {
    ...payload,
    iat: now,
    exp: now + SESSION_TTL_MS
  };
  const body = Buffer.from(JSON.stringify(fullPayload), "utf8").toString("base64url");
  const sig = crypto2.createHmac("sha256", sessionSecret).update(body).digest("base64url");
  return `${body}.${sig}`;
}
function verifySessionToken(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  const expectedSig = crypto2.createHmac("sha256", sessionSecret).update(body).digest("base64url");
  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expectedBuf.length || !crypto2.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (!parsed || typeof parsed.exp !== "number" || parsed.exp < Date.now()) {
      return null;
    }
    if (parsed.role !== "manager" && parsed.role !== "operator") return null;
    return parsed;
  } catch {
    return null;
  }
}
function extractBearerToken(req) {
  const auth = req.headers.authorization;
  if (!auth || typeof auth !== "string") return void 0;
  const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
  return match ? match[1] : void 0;
}
function parseCookies(cookieHeader) {
  if (!cookieHeader || typeof cookieHeader !== "string") return {};
  const result = {};
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}
function isHttpsRequest(req) {
  const proto = req.headers["x-forwarded-proto"];
  const protoStr = Array.isArray(proto) ? proto[0] : proto;
  return Boolean(req.secure || typeof protoStr === "string" && protoStr.split(",")[0].trim() === "https");
}
function setOperatorSessionCookie(req, res, token) {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1e3);
  const attrs = isHttpsRequest(req) ? "HttpOnly; Secure; SameSite=None; Partitioned" : "HttpOnly; SameSite=Lax";
  res.append(
    "Set-Cookie",
    `${OPERATOR_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAgeSec}; ${attrs}`
  );
}
function clearOperatorSessionCookie(req, res) {
  const attrs = isHttpsRequest(req) ? "HttpOnly; Secure; SameSite=None; Partitioned" : "HttpOnly; SameSite=Lax";
  res.append(
    "Set-Cookie",
    `${OPERATOR_COOKIE_NAME}=; Path=/; Max-Age=0; ${attrs}`
  );
}
function verifyCookieMutationCsrf(req) {
  const customHeader = req.headers["x-requested-with"];
  if (typeof customHeader === "string" && customHeader.toLowerCase() === "xmlhttprequest") {
    return true;
  }
  const origin = req.headers.origin;
  const expectedHost = (req.headers["x-forwarded-host"] || req.headers.host || "").toString().split(",")[0].trim().toLowerCase();
  if (typeof origin === "string" && expectedHost) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      return originHost === expectedHost;
    } catch {
      return false;
    }
  }
  return false;
}
function extractOperatorAuthToken(req) {
  const bearer = extractBearerToken(req);
  if (bearer) {
    return { token: bearer, viaCookie: false, csrfValid: true };
  }
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[OPERATOR_COOKIE_NAME];
  if (!cookieToken) {
    return { token: void 0, viaCookie: false, csrfValid: true };
  }
  const isMutation = ["POST", "PUT", "PATCH", "DELETE"].includes(req.method.toUpperCase());
  const csrfValid = !isMutation || verifyCookieMutationCsrf(req);
  return { token: cookieToken, viaCookie: true, csrfValid };
}
function sanitizeUserForClient(user) {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    balance: roundBirr2(user.balance),
    status: user.status,
    totalCredited: roundBirr2(user.totalCredited),
    totalDeducted: roundBirr2(user.totalDeducted),
    totalGameFees: roundBirr2(user.totalGameFees),
    totalBetHandled: roundBirr2(user.totalBetHandled),
    gamesCount: user.gamesCount,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    lastActiveAt: user.lastActiveAt
  };
}
var lazyInitPromise = null;
async function ensureSessionSecret() {
  if (sessionSecret) return sessionSecret;
  const candidate = crypto2.randomBytes(32).toString("hex");
  sessionSecret = await getOrCreateAppSecret(SESSION_SECRET_KEY, candidate);
  return sessionSecret;
}
async function migrateLegacyLocalUserIfPresent(user) {
  try {
    const [existingCartelas, existingHistory, existingSettings] = await Promise.all([
      listCartelas(user.username),
      listGameHistory(user.username, 1),
      getUserSettings(user.username)
    ]);
    if (existingCartelas.length === 0) {
      const diskCartelas = await readCartelasSeedFromDisk(
        resolveUserDataFile(user.id, "cartelas.json")
      );
      if (diskCartelas.length > 0) {
        await upsertCartelasBulk(user.username, diskCartelas);
        await saveCartelasMeta(user.username, { initialized: true });
      }
    }
    if (existingHistory.length === 0) {
      const diskHistoryRaw = await readJsonFile(
        resolveUserDataFile(user.id, "history.json"),
        []
      );
      if (Array.isArray(diskHistoryRaw)) {
        const validHistory = diskHistoryRaw.filter(isValidHistoryEntry).map((e) => ({
          ...e,
          username: user.username,
          operatorUserId: user.id
        }));
        if (validHistory.length > 0) {
          await upsertGameHistoryBulk(user.username, validHistory);
        }
      }
      const diskLedgerRaw = await readJsonFile(
        resolveUserDataFile(user.id, "daily-ledger.json"),
        {}
      );
      const validLedger = Object.values(sanitizeDailyLedgerMap(diskLedgerRaw));
      if (validLedger.length > 0) {
        await upsertDailyLedgerMonotonicBulk(user.username, validLedger);
      }
    }
    if (!existingSettings) {
      const diskSettings = sanitizeSettingsPatch(
        await readJsonFile(resolveUserDataFile(user.id, "settings.json"), null)
      );
      if (Object.keys(diskSettings).length > 0) {
        await mergeUserSettings(user.username, diskSettings);
      }
    }
  } catch {
  }
}
async function ensureDefaultSkyAccountSeed() {
  const alreadyDone = await getAppSecret(SKY_SEED_SECRET_KEY);
  if (alreadyDone === "true") return;
  const legacyUsersRaw = await readJsonFile(USERS_FILE, []);
  if (Array.isArray(legacyUsersRaw)) {
    for (const raw of legacyUsersRaw) {
      if (raw && typeof raw === "object" && typeof raw.id === "string" && typeof raw.username === "string" && typeof raw.passwordHash === "string" && typeof raw.passwordSalt === "string") {
        const u = raw;
        await insertManagedUserIfAbsent(u);
        await migrateLegacyLocalUserIfPresent(u);
      }
    }
  }
  let skyUser = await getManagedUserByUsername("sky");
  if (!skyUser) {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const { hash, salt } = hashPassword("11223333");
    const created = await insertManagedUserIfAbsent({
      id: "usr-sky",
      username: "sky",
      displayName: "Sky",
      passwordHash: hash,
      passwordSalt: salt,
      balance: 0,
      status: "active",
      totalCredited: 0,
      totalDeducted: 0,
      totalGameFees: 0,
      totalBetHandled: 0,
      gamesCount: 0,
      createdAt: now,
      updatedAt: now,
      lastActiveAt: null
    });
    skyUser = created.user ?? await getManagedUserByUsername("sky");
  }
  if (skyUser) {
    const meta = await getCartelasMeta(skyUser.username);
    if (!meta || meta.seedVersion < SKY_SEED_VERSION) {
      const [existingCartelas, deletedIds, seedCartelas] = await Promise.all([
        listCartelas(skyUser.username),
        listDeletedCardIds(skyUser.username),
        readCartelasSeedFromDisk(SKY_SEED_CARTELAS_FILE)
      ]);
      const deletedSet = new Set(deletedIds);
      const existingIds = new Set(existingCartelas.map((c) => c.id));
      const existingNumbers = new Set(existingCartelas.map((c) => c.cardNumber));
      const additions = seedCartelas.filter(
        (card) => !deletedSet.has(card.id) && !existingIds.has(card.id) && !existingNumbers.has(card.cardNumber)
      );
      if (additions.length > 0) {
        await upsertCartelasBulk(skyUser.username, additions);
      }
      await saveCartelasMeta(skyUser.username, {
        initialized: true,
        seedVersion: SKY_SEED_VERSION
      });
    }
  }
  await setAppSecret(SKY_SEED_SECRET_KEY, "true");
}
async function ensureDatabaseReady() {
  if (!lazyInitPromise) {
    lazyInitPromise = (async () => {
      await ensureSessionSecret();
      await ensureDefaultSkyAccountSeed();
    })().catch((err) => {
      lazyInitPromise = null;
      throw err;
    });
  }
  return lazyInitPromise;
}
function createApiApp() {
  const app2 = express();
  app2.set("trust proxy", 1);
  app2.set("etag", false);
  app2.use(express.json({ limit: "1mb" }));
  app2.use("/api", async (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    res.setHeader("Surrogate-Control", "no-store");
    try {
      await ensureDatabaseReady();
      next();
    } catch {
      res.status(503).json({ error: "Database service temporarily unavailable." });
    }
  });
  const requireOperatorAuth = async (req, res, next) => {
    const { token, csrfValid } = extractOperatorAuthToken(req);
    if (!csrfValid) {
      res.status(403).json({ error: "Cross-site request rejected." });
      return;
    }
    const payload = verifySessionToken(token);
    if (!payload || payload.role !== "operator" || !payload.userId) {
      res.status(401).json({ error: "Operator authentication required." });
      return;
    }
    try {
      const user = await getManagedUserById(payload.userId);
      if (!user) {
        res.status(401).json({ error: "Account no longer exists." });
        return;
      }
      if (user.status === "blocked") {
        res.status(403).json({
          error: "Your account has been blocked by the Account Manager.",
          code: "ACCOUNT_BLOCKED"
        });
        return;
      }
      req.operatorUser = user;
      next();
    } catch {
      res.status(500).json({ error: "Failed to verify operator session." });
    }
  };
  app2.get("/api/cartelas", requireOperatorAuth, async (req, res) => {
    const operatorUser = req.operatorUser;
    try {
      const [cartelas2, deletedIds, meta] = await Promise.all([
        listCartelas(operatorUser.username),
        listDeletedCardIds(operatorUser.username),
        getCartelasMeta(operatorUser.username)
      ]);
      const initialized = Boolean(meta?.initialized || cartelas2.length > 0 || deletedIds.length > 0);
      res.json({ cartelas: cartelas2, deletedIds, initialized });
    } catch {
      res.status(500).json({ error: "Failed to load saved cartelas." });
    }
  });
  app2.post("/api/cartelas", requireOperatorAuth, async (req, res) => {
    if (!isValidCartela(req.body)) {
      res.status(400).json({ error: "Invalid cartela payload." });
      return;
    }
    const operatorUser = req.operatorUser;
    try {
      const outcome = await upsertCartelaTx(operatorUser.username, req.body);
      if (outcome.status === 409) {
        res.status(409).json({ error: outcome.error, cartelas: outcome.cartelas });
        return;
      }
      res.json({ cartela: outcome.cartela, cartelas: outcome.cartelas });
    } catch {
      res.status(500).json({ error: "Failed to save cartela." });
    }
  });
  app2.post("/api/cartelas/sync", requireOperatorAuth, async (req, res) => {
    const operatorUser = req.operatorUser;
    const incomingList = Array.isArray(req.body?.cartelas) ? req.body.cartelas.filter(isValidCartela) : [];
    try {
      const merged = await syncCartelasTx(operatorUser.username, incomingList);
      res.json({ cartelas: merged });
    } catch {
      res.status(500).json({ error: "Failed to sync cartelas." });
    }
  });
  app2.delete("/api/cartelas/:id", requireOperatorAuth, async (req, res) => {
    const targetId = req.params.id;
    if (!targetId || targetId.length > 120) {
      res.status(400).json({ error: "Invalid cartela ID." });
      return;
    }
    const operatorUser = req.operatorUser;
    try {
      const updated = await deleteCartelaTx(operatorUser.username, targetId);
      res.json({ deleted: true, cartelas: updated });
    } catch {
      res.status(500).json({ error: "Failed to delete cartela." });
    }
  });
  app2.get("/api/history", requireOperatorAuth, async (req, res) => {
    const operatorUser = req.operatorUser;
    try {
      const result = await readAndMergeUserLedgerFromDb(operatorUser.username);
      res.json(result);
    } catch {
      res.status(500).json({ error: "Failed to load game history." });
    }
  });
  app2.post("/api/history", requireOperatorAuth, async (req, res) => {
    if (!isValidHistoryEntry(req.body)) {
      res.status(400).json({ error: "Invalid game history entry." });
      return;
    }
    const operatorUser = req.operatorUser;
    const snapshot = sanitizeDailyLedgerRecord(
      req.body.dailyLedgerSnapshot
    );
    const incoming = {
      id: req.body.id,
      playedAt: req.body.playedAt,
      cartelaCount: req.body.cartelaCount,
      stakeAmount: req.body.stakeAmount,
      commissionPercent: req.body.commissionPercent,
      calledCount: req.body.calledCount,
      winnerCardNumber: req.body.winnerCardNumber,
      username: operatorUser.username,
      operatorUserId: operatorUser.id
    };
    try {
      await upsertGameHistoryBulk(operatorUser.username, [incoming]);
      if (snapshot) {
        await upsertDailyLedgerMonotonicBulk(operatorUser.username, [snapshot]);
      }
      const next = await readAndMergeUserLedgerFromDb(operatorUser.username);
      res.json({ entry: incoming, history: next.history, dailyLedger: next.dailyLedger });
    } catch {
      res.status(500).json({ error: "Failed to save game history." });
    }
  });
  app2.patch("/api/history/:id", requireOperatorAuth, async (req, res) => {
    const targetId = req.params.id;
    if (!targetId || targetId.length > 120) {
      res.status(400).json({ error: "Invalid history entry ID." });
      return;
    }
    const calledCount = req.body?.calledCount;
    const winnerCardNumber = req.body?.winnerCardNumber;
    if (calledCount !== void 0 && (typeof calledCount !== "number" || !Number.isInteger(calledCount) || calledCount < 0 || calledCount > 75)) {
      res.status(400).json({ error: "Invalid calledCount." });
      return;
    }
    if (winnerCardNumber !== void 0 && winnerCardNumber !== null && (typeof winnerCardNumber !== "number" || !Number.isInteger(winnerCardNumber) || winnerCardNumber <= 0)) {
      res.status(400).json({ error: "Invalid winnerCardNumber." });
      return;
    }
    const operatorUser = req.operatorUser;
    try {
      const updated = await updateGameHistoryEntry(operatorUser.username, targetId, {
        ...calledCount !== void 0 ? { calledCount } : {},
        ...winnerCardNumber !== void 0 ? { winnerCardNumber } : {}
      });
      if (!updated) {
        res.status(404).json({ error: "Game history entry not found." });
        return;
      }
      res.json({ entry: updated });
    } catch {
      res.status(500).json({ error: "Failed to update game history." });
    }
  });
  app2.post("/api/history/sync", requireOperatorAuth, async (req, res) => {
    const operatorUser = req.operatorUser;
    const incomingList = Array.isArray(req.body?.history) ? req.body.history.filter(isValidHistoryEntry).map((entry) => ({
      id: entry.id,
      playedAt: entry.playedAt,
      cartelaCount: entry.cartelaCount,
      stakeAmount: entry.stakeAmount,
      commissionPercent: entry.commissionPercent,
      calledCount: entry.calledCount,
      winnerCardNumber: entry.winnerCardNumber,
      username: operatorUser.username,
      operatorUserId: operatorUser.id
    })) : [];
    const incomingLedger = sanitizeDailyLedgerMap(req.body?.dailyLedger);
    try {
      if (incomingList.length > 0) {
        await upsertGameHistoryBulk(operatorUser.username, incomingList);
      }
      const ledgerRecords = Object.values(incomingLedger);
      if (ledgerRecords.length > 0) {
        await upsertDailyLedgerMonotonicBulk(operatorUser.username, ledgerRecords);
      }
      const merged = await readAndMergeUserLedgerFromDb(operatorUser.username);
      res.json(merged);
    } catch {
      res.status(500).json({ error: "Failed to sync game history." });
    }
  });
  app2.get("/api/settings", requireOperatorAuth, async (req, res) => {
    const operatorUser = req.operatorUser;
    try {
      const [uniqueDisplayId, userSettings2, globalDefaults] = await Promise.all([
        ensureUniqueDisplayUserId(operatorUser.username),
        getUserSettings(operatorUser.username),
        getUserSettings(GLOBAL_SETTINGS_KEY)
      ]);
      res.json({
        settings: {
          ...globalDefaults ?? {},
          ...userSettings2 ?? {},
          userId: uniqueDisplayId
        },
        source: "user"
      });
    } catch {
      res.status(500).json({ error: "Failed to load settings." });
    }
  });
  app2.put("/api/settings", requireOperatorAuth, async (req, res) => {
    const patch = sanitizeSettingsPatch(req.body);
    delete patch.userId;
    const operatorUser = req.operatorUser;
    try {
      const uniqueDisplayId = await ensureUniqueDisplayUserId(operatorUser.username);
      const updated = await mergeUserSettings(operatorUser.username, {
        ...patch,
        userId: uniqueDisplayId
      });
      res.json({ settings: { ...updated, userId: uniqueDisplayId } });
    } catch {
      res.status(500).json({ error: "Failed to save settings." });
    }
  });
  const requireManagerAuth = (req, res, next) => {
    const payload = verifySessionToken(extractBearerToken(req));
    if (!payload || payload.role !== "manager") {
      res.status(401).json({ error: "Manager authentication required." });
      return;
    }
    next();
  };
  app2.get("/api/manager/auth/status", async (_req, res) => {
    try {
      const record = await getManagerAuth();
      res.json({ configured: Boolean(record), envManaged: false });
    } catch {
      res.status(500).json({ error: "Failed to check manager auth status." });
    }
  });
  app2.post("/api/manager/auth/setup", async (req, res) => {
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (password.length < 4 || password.length > 128) {
      res.status(400).json({ error: "Password must be between 4 and 128 characters." });
      return;
    }
    try {
      const { hash, salt } = hashPassword(password);
      const record = {
        passwordHash: hash,
        passwordSalt: salt,
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      const created = await createManagerAuthIfAbsent(record);
      if (!created) {
        res.status(409).json({ error: "Manager password has already been claimed." });
        return;
      }
      const token = signSessionToken({ role: "manager", username: "manager" });
      res.json({ token });
    } catch {
      res.status(500).json({ error: "Failed to set up manager password." });
    }
  });
  app2.post("/api/manager/auth/login", async (req, res) => {
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!password || password.length > 128) {
      res.status(400).json({ error: "Password is required." });
      return;
    }
    try {
      const record = await getManagerAuth();
      if (!record) {
        res.status(409).json({ error: "Manager password is not set up yet." });
        return;
      }
      if (!verifyScryptPassword(password, record.passwordHash, record.passwordSalt)) {
        res.status(401).json({ error: "Invalid manager password." });
        return;
      }
      res.json({ token: signSessionToken({ role: "manager", username: "manager" }) });
    } catch {
      res.status(500).json({ error: "Failed to sign in." });
    }
  });
  app2.patch("/api/manager/auth/password", requireManagerAuth, async (req, res) => {
    const currentPassword = typeof req.body?.currentPassword === "string" ? req.body.currentPassword : "";
    const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";
    if (newPassword.length < 4 || newPassword.length > 128) {
      res.status(400).json({ error: "New password must be between 4 and 128 characters." });
      return;
    }
    try {
      const record = await getManagerAuth();
      if (!record) {
        res.status(404).json({ error: "Manager password record not found." });
        return;
      }
      if (!verifyScryptPassword(currentPassword, record.passwordHash, record.passwordSalt)) {
        res.status(401).json({ error: "Current manager password is incorrect." });
        return;
      }
      const { hash, salt } = hashPassword(newPassword);
      await updateManagerAuthPassword(hash, salt);
      res.json({ updated: true });
    } catch {
      res.status(500).json({ error: "Failed to update manager password." });
    }
  });
  app2.get("/api/manager/overview", requireManagerAuth, async (_req, res) => {
    try {
      const [users2, transactions, history, gameControl2, settings, cardCounts] = await Promise.all([
        listManagedUsers(),
        listTransactions(500),
        listAllGameHistory(MAX_HISTORY_ENTRIES),
        getGameControl(),
        getUserSettings(GLOBAL_SETTINGS_KEY),
        getCartelaCountsByUsername()
      ]);
      const displayUserIds = await Promise.all(
        users2.map((u) => ensureUniqueDisplayUserId(u.username))
      );
      const safeUsers = users2.map((u, idx) => ({
        ...sanitizeUserForClient(u),
        displayUserId: displayUserIds[idx],
        cardsCount: cardCounts.get(u.username) ?? 0
      }));
      let totalPlayersBet = 0;
      let totalHouseProfit = 0;
      for (const entry of history) {
        const bet = entry.cartelaCount * entry.stakeAmount;
        const profit = bet * entry.commissionPercent / 100;
        totalPlayersBet += bet;
        totalHouseProfit += profit;
      }
      const summary = {
        totalUsers: safeUsers.length,
        activeUsers: safeUsers.filter((u) => u.status === "active").length,
        blockedUsers: safeUsers.filter((u) => u.status === "blocked").length,
        totalBalance: roundBirr2(safeUsers.reduce((sum, u) => sum + u.balance, 0)),
        totalCredited: roundBirr2(safeUsers.reduce((sum, u) => sum + u.totalCredited, 0)),
        totalDeducted: roundBirr2(safeUsers.reduce((sum, u) => sum + u.totalDeducted, 0)),
        totalGameFees: roundBirr2(safeUsers.reduce((sum, u) => sum + u.totalGameFees, 0)),
        totalGames: history.length,
        totalPlayersBet: roundBirr2(totalPlayersBet),
        totalHouseProfit: roundBirr2(totalHouseProfit)
      };
      res.json({
        users: safeUsers,
        transactions,
        history: history.slice(0, 500),
        gameControl: gameControl2,
        settings: settings ?? {},
        summary
      });
    } catch {
      res.status(500).json({ error: "Failed to load manager overview." });
    }
  });
  app2.post("/api/manager/copy-cartelas", requireManagerAuth, async (req, res) => {
    const sourceRaw = typeof req.body?.sourceUserId === "string" ? req.body.sourceUserId.trim() : "";
    const targetRaw = typeof req.body?.targetUserId === "string" ? req.body.targetUserId.trim() : "";
    const mode = req.body?.mode === "replace" ? "replace" : "merge";
    if (!/^[a-zA-Z0-9_.-]{2,80}$/.test(sourceRaw) || !/^[a-zA-Z0-9_.-]{2,80}$/.test(targetRaw)) {
      res.status(400).json({ error: "Enter valid source and target User IDs." });
      return;
    }
    try {
      const [sourceUser, targetUser] = await Promise.all([
        findManagedUserByIdentifier(sourceRaw),
        findManagedUserByIdentifier(targetRaw)
      ]);
      if (!sourceUser) {
        res.status(404).json({ error: `Source user "${sourceRaw}" was not found.` });
        return;
      }
      if (!targetUser) {
        res.status(404).json({ error: `Target user "${targetRaw}" was not found.` });
        return;
      }
      if (sourceUser.username === targetUser.username) {
        res.status(400).json({ error: "Source and target accounts must be different." });
        return;
      }
      const result = await copyCartelasBetweenUsersTx(
        sourceUser.username,
        targetUser.username,
        mode
      );
      res.json({
        sourceUsername: sourceUser.username,
        targetUsername: targetUser.username,
        mode,
        ...result
      });
    } catch {
      res.status(500).json({ error: "Failed to copy cards between accounts." });
    }
  });
  app2.post("/api/manager/users", requireManagerAuth, async (req, res) => {
    const rawUsername = typeof req.body?.username === "string" ? req.body.username.trim().toLowerCase() : "";
    const displayName = typeof req.body?.displayName === "string" ? req.body.displayName.trim().slice(0, 60) : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const initialBalanceRaw = typeof req.body?.initialBalance === "number" ? req.body.initialBalance : 0;
    if (!/^[a-z0-9_.-]{2,32}$/.test(rawUsername)) {
      res.status(400).json({
        error: "Username must be 2-32 characters (letters, numbers, _, ., -)."
      });
      return;
    }
    if (password.length < 4 || password.length > 128) {
      res.status(400).json({ error: "Password must be between 4 and 128 characters." });
      return;
    }
    if (!Number.isFinite(initialBalanceRaw) || initialBalanceRaw < 0 || initialBalanceRaw > 1e7) {
      res.status(400).json({ error: "Initial balance must be a valid non-negative amount." });
      return;
    }
    const initialBalance = roundBirr2(initialBalanceRaw);
    try {
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const { hash, salt } = hashPassword(password);
      const uniqueUserId = await allocateUniqueUserId();
      const newUser = {
        id: uniqueUserId,
        username: rawUsername,
        displayName: displayName || rawUsername,
        passwordHash: hash,
        passwordSalt: salt,
        balance: initialBalance,
        status: "active",
        totalCredited: initialBalance,
        totalDeducted: 0,
        totalGameFees: 0,
        totalBetHandled: 0,
        gamesCount: 0,
        createdAt: now,
        updatedAt: now,
        lastActiveAt: null
      };
      const openingTx = initialBalance > 0 ? {
        id: `tx-${Date.now()}-${crypto2.randomBytes(3).toString("hex")}`,
        userId: newUser.id,
        username: newUser.username,
        type: "credit",
        amount: initialBalance,
        balanceAfter: initialBalance,
        note: "Initial opening balance",
        createdAt: now
      } : void 0;
      const outcome = await insertManagedUserIfAbsent(newUser, openingTx);
      if (!outcome.inserted || !outcome.user) {
        res.status(409).json({ error: `Username "${rawUsername}" already exists.` });
        return;
      }
      await mergeUserSettings(outcome.user.username, { userId: outcome.user.id });
      res.status(201).json({ user: sanitizeUserForClient(outcome.user) });
    } catch {
      res.status(500).json({ error: "Failed to create user account." });
    }
  });
  app2.post("/api/manager/users/:id/balance", requireManagerAuth, async (req, res) => {
    const userId = req.params.id;
    const action = req.body?.action;
    const amountRaw = req.body?.amount;
    const note = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 120) : "";
    if (!userId || !/^[a-zA-Z0-9_-]{3,80}$/.test(userId)) {
      res.status(400).json({ error: "Invalid user ID." });
      return;
    }
    if (action !== "credit" && action !== "deduct") {
      res.status(400).json({ error: "Action must be credit or deduct." });
      return;
    }
    if (typeof amountRaw !== "number" || !Number.isFinite(amountRaw) || amountRaw <= 0 || amountRaw > 1e7) {
      res.status(400).json({ error: "Amount must be a positive number." });
      return;
    }
    const amount = roundBirr2(amountRaw);
    try {
      const outcome = await adjustManagedUserBalanceTx({
        userId,
        action,
        amount,
        note,
        txId: `tx-${Date.now()}-${crypto2.randomBytes(3).toString("hex")}`
      });
      if (outcome.status !== 200) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.json({ user: sanitizeUserForClient(outcome.user), transaction: outcome.transaction });
    } catch {
      res.status(500).json({ error: "Failed to update user balance." });
    }
  });
  app2.patch("/api/manager/users/:id/status", requireManagerAuth, async (req, res) => {
    const userId = req.params.id;
    const status = req.body?.status;
    if (!userId || !/^[a-zA-Z0-9_-]{3,80}$/.test(userId)) {
      res.status(400).json({ error: "Invalid user ID." });
      return;
    }
    if (status !== "active" && status !== "blocked") {
      res.status(400).json({ error: "Status must be active or blocked." });
      return;
    }
    try {
      const updated = await updateManagedUserStatus(userId, status);
      if (!updated) {
        res.status(404).json({ error: "User not found." });
        return;
      }
      res.json({ user: sanitizeUserForClient(updated) });
    } catch {
      res.status(500).json({ error: "Failed to update user status." });
    }
  });
  app2.patch("/api/manager/users/:id/password", requireManagerAuth, async (req, res) => {
    const userId = req.params.id;
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!userId || !/^[a-zA-Z0-9_-]{3,80}$/.test(userId)) {
      res.status(400).json({ error: "Invalid user ID." });
      return;
    }
    if (password.length < 4 || password.length > 128) {
      res.status(400).json({ error: "Password must be between 4 and 128 characters." });
      return;
    }
    try {
      const { hash, salt } = hashPassword(password);
      const ok = await updateManagedUserPassword(userId, hash, salt);
      if (!ok) {
        res.status(404).json({ error: "User not found." });
        return;
      }
      res.json({ updated: true });
    } catch {
      res.status(500).json({ error: "Failed to reset user password." });
    }
  });
  app2.delete("/api/manager/users/:id", requireManagerAuth, async (req, res) => {
    const userId = req.params.id;
    if (!userId || !/^[a-zA-Z0-9_-]{3,80}$/.test(userId)) {
      res.status(400).json({ error: "Invalid user ID." });
      return;
    }
    try {
      const deleted = await deleteManagedUser(userId);
      if (!deleted) {
        res.status(404).json({ error: "User not found." });
        return;
      }
      res.json({ deleted: true });
    } catch {
      res.status(500).json({ error: "Failed to delete user." });
    }
  });
  app2.patch("/api/manager/control", requireManagerAuth, async (req, res) => {
    const patchControl = typeof req.body?.globalLocked === "boolean" ? req.body.globalLocked : void 0;
    const notice = typeof req.body?.notice === "string" ? req.body.notice.trim().slice(0, 200) : void 0;
    const settingsPatch = sanitizeSettingsPatch(req.body?.settings);
    delete settingsPatch.userId;
    try {
      const currentControl = await getGameControl();
      const nextControl = {
        globalLocked: patchControl !== void 0 ? patchControl : currentControl.globalLocked,
        notice: notice !== void 0 ? notice : currentControl.notice,
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      await saveGameControl(nextControl);
      let nextSettings = await getUserSettings(GLOBAL_SETTINGS_KEY) ?? {};
      if (Object.keys(settingsPatch).length > 0) {
        nextSettings = await mergeUserSettings(GLOBAL_SETTINGS_KEY, settingsPatch);
        const users2 = await listManagedUsers();
        await Promise.all(users2.map((u) => mergeUserSettings(u.username, settingsPatch)));
      }
      res.json({ gameControl: nextControl, settings: nextSettings });
    } catch {
      res.status(500).json({ error: "Failed to update game controls." });
    }
  });
  app2.get("/api/manager/backup", requireManagerAuth, async (_req, res) => {
    try {
      const [users2, transactions, gameControl2, settings] = await Promise.all([
        listManagedUsers(),
        listTransactions(MAX_TRANSACTIONS),
        getGameControl(),
        getUserSettings(GLOBAL_SETTINGS_KEY)
      ]);
      const settingsByUser = await getSettingsBatch(users2.map((u) => u.username));
      const userData = {};
      for (const u of users2) {
        const [cartelas2, deletedIds, ledgerBundle] = await Promise.all([
          listCartelas(u.username),
          listDeletedCardIds(u.username),
          readAndMergeUserLedgerFromDb(u.username)
        ]);
        userData[u.id] = {
          cartelas: cartelas2,
          deletedIds,
          history: ledgerBundle.history,
          dailyLedger: ledgerBundle.dailyLedger,
          settings: settingsByUser.get(u.username) ?? null
        };
      }
      res.json({
        version: 1,
        exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
        users: users2,
        transactions,
        gameControl: gameControl2,
        settings: settings ?? {},
        userData
      });
    } catch {
      res.status(500).json({ error: "Failed to export manager backup." });
    }
  });
  const safeJsonForManagerScript = (data) => JSON.stringify(data).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
  const buildManagerFullOfflineHtml = async () => {
    const offlineHtmlPath = path.resolve(PROJECT_ROOT, "offline-dist", "SKY1-Bingo-Offline.html");
    let html = await fs.readFile(offlineHtmlPath, "utf-8");
    const [users2, transactions, gameControl2, globalSettings] = await Promise.all([
      listManagedUsers(),
      listTransactions(500),
      getGameControl(),
      getUserSettings(GLOBAL_SETTINGS_KEY)
    ]);
    const [settingsByUser, displayIds] = await Promise.all([
      getSettingsBatch(users2.map((u) => u.username)),
      Promise.all(users2.map((u) => ensureUniqueDisplayUserId(u.username)))
    ]);
    const userDataByUsername = {};
    const safeUsers = await Promise.all(
      users2.map(async (u, idx) => {
        const [cartelas2, deletedIds, ledgerBundle] = await Promise.all([
          listCartelas(u.username),
          listDeletedCardIds(u.username),
          readAndMergeUserLedgerFromDb(u.username)
        ]);
        userDataByUsername[u.username] = {
          cartelas: cartelas2,
          deletedIds,
          history: ledgerBundle.history,
          dailyLedger: ledgerBundle.dailyLedger,
          settings: settingsByUser.get(u.username) ?? null
        };
        return {
          ...sanitizeUserForClient(u),
          displayUserId: displayIds[idx],
          cardsCount: cartelas2.length
        };
      })
    );
    const fullDataPayload = {
      users: safeUsers,
      transactions,
      gameControl: gameControl2,
      globalSettings: globalSettings ?? {},
      userDataByUsername
    };
    html = html.replace(
      /\/\*SKY1_FULL_MODE_START\*\/[\s\S]*?\/\*SKY1_FULL_MODE_END\*\//,
      () => "/*SKY1_FULL_MODE_START*/window.__SKY1_OFFLINE_FULL_MODE__ = true;/*SKY1_FULL_MODE_END*/"
    );
    html = html.replace(
      /\/\*SKY1_FULL_DATA_START\*\/[\s\S]*?\/\*SKY1_FULL_DATA_END\*\//,
      () => `/*SKY1_FULL_DATA_START*/window.__SKY1_OFFLINE_FULL_DATA__ = ${safeJsonForManagerScript(fullDataPayload)};/*SKY1_FULL_DATA_END*/`
    );
    return html;
  };
  app2.get("/api/manager/offline-full-html", requireManagerAuth, async (_req, res) => {
    try {
      const html = await buildManagerFullOfflineHtml();
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="SKY1-Bingo-Full.html"');
      res.setHeader("Cache-Control", "no-store");
      res.send(html);
    } catch {
      res.status(500).json({
        error: "Full offline HTML could not be built. Run npm run build:offline first."
      });
    }
  });
  app2.get("/api/manager/offline-full-zip", requireManagerAuth, async (_req, res) => {
    try {
      const html = await buildManagerFullOfflineHtml();
      const folder = "SKY1-Bingo-Full-App";
      const makeChromeLauncher = (hashSuffix = "") => [
        "@echo off",
        "setlocal",
        `set "TARGET=%~dp0SKY1-Bingo-Full.html"`,
        hashSuffix ? `set "URL=file:///%TARGET:\\=/%${hashSuffix}"` : `set "URL=%TARGET%"`,
        'if exist "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" (',
        '  start "" "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" "%URL%"',
        "  exit /b 0",
        ")",
        'if exist "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe" (',
        '  start "" "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe" "%URL%"',
        "  exit /b 0",
        ")",
        'if exist "%LocalAppData%\\Google\\Chrome\\Application\\chrome.exe" (',
        '  start "" "%LocalAppData%\\Google\\Chrome\\Application\\chrome.exe" "%URL%"',
        "  exit /b 0",
        ")",
        'start "" "%URL%"',
        ""
      ].join("\r\n");
      const readme = [
        "SKY1 Bingo \u2014 FULL Offline Application (Game + Manager + Cards)",
        "==============================================================",
        "",
        "\u12A0\u1320\u1243\u1240\u121D (Amharic):",
        "1. \u12ED\u1205\u1295 ZIP \u134B\u12ED\u120D Extract (Unzip) \u12EB\u12F5\u122D\u1309\u1362",
        "2. \u130C\u1219\u1295 \u1208\u1218\u12AD\u1348\u1275\u1361 Start-Game.bat \u12C8\u12ED\u121D SKY1-Bingo-Full.html \u12E8\u121A\u1208\u12CD\u1295 \u1201\u1208\u1274 \u12ED\u132B\u1291\u1362",
        "3. \u121B\u1293\u1300\u122D (\u12A0\u12F2\u1235 user \u1208\u1218\u134D\u1320\u122D\u1363 \u1263\u120B\u1295\u1235 \u12A5\u1293 \u12AB\u122D\u1274\u120B \u1208\u1218\u1246\u1323\u1320\u122D)\u1361 Start-Manager.bat \u12E8\u121A\u1208\u12CD\u1295 \u12ED\u132B\u1291\u1362",
        "   (\u1218\u1300\u1218\u122A\u12EB \u1232\u12A8\u134D\u1271 \u12E8\u122B\u1235\u12CE\u1295 \u121B\u1293\u1300\u122D password \u12EB\u1235\u1308\u1261\u1362)",
        "4. \u12AB\u122D\u1274\u120B\u12CE\u127D\u1295 \u1265\u127B \u1208\u121B\u12E8\u1275\u1361 Start-Cards.bat \u12E8\u121A\u1208\u12CD\u1295 \u12ED\u132B\u1291\u1362",
        "5. \u1201\u1209\u121D \u1270\u1320\u1243\u121A\u12CE\u127D\u1363 \u1201\u1209\u121D \u12AB\u122D\u1274\u120B\u12CE\u127D\u1363 \u12E8\u1328\u12CB\u1273 \u1273\u122A\u12AD \u12A5\u1293 76 \u12E8\u12F5\u121D\u133D \u1245\u1302\u12CE\u127D \u1260\u12CD\u1235\u1321 \u12A0\u1209 \u2014 \u12A2\u1295\u1270\u122D\u1294\u1275 \u12A0\u12EB\u1235\u1348\u120D\u130D\u121D\u1362",
        "",
        "How to Use (English):",
        "1. Extract this ZIP archive to any folder.",
        "2. Double-click Start-Game.bat (or SKY1-Bingo-Full.html) to open the Bingo Game.",
        "3. Double-click Start-Manager.bat to open Account Manager (create users, balances, Copy Cards).",
        "4. Double-click Start-Cards.bat to open the Cards Viewer.",
        "5. All data changes are saved locally inside your browser.",
        ""
      ].join("\r\n");
      const zipBuf = buildZipBuffer([
        { name: `${folder}/SKY1-Bingo-Full.html`, content: html },
        { name: `${folder}/Start-Game.bat`, content: makeChromeLauncher("") },
        { name: `${folder}/Start-Manager.bat`, content: makeChromeLauncher("#/manager") },
        { name: `${folder}/Start-Cards.bat`, content: makeChromeLauncher("#/cards") },
        { name: `${folder}/README.txt`, content: readme }
      ]);
      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Disposition", 'attachment; filename="SKY1-Bingo-Full-App.zip"');
      res.setHeader("Content-Length", String(zipBuf.length));
      res.setHeader("Cache-Control", "no-store");
      res.send(zipBuf);
    } catch {
      res.status(500).json({
        error: "Full offline package could not be built. Run npm run build:offline first."
      });
    }
  });
  app2.get("/api/manager/online-full-zip", requireManagerAuth, async (_req, res) => {
    try {
      const folder = "SKY1-Bingo-Online-Full";
      const zipEntries = [];
      const rootAllowlist = [
        "index.html",
        "offline.html",
        "package.json",
        "package-lock.json",
        "tsconfig.json",
        "vite.config.ts",
        "vite.offline.config.ts",
        "eslint.config.js",
        "server.ts",
        "vercel.json",
        "sky-cartelas-seed.json",
        "metadata.json",
        "README.md",
        "PROJECT_HANDOFF.md",
        ".env.example",
        "firebase-applet-config.json",
        "firebase-blueprint.json",
        "firestore.rules"
      ];
      for (const relFile of rootAllowlist) {
        const absPath = path.resolve(PROJECT_ROOT, relFile);
        try {
          const data = await fs.readFile(absPath);
          zipEntries.push({ name: `${folder}/${relFile}`, content: data });
        } catch {
        }
      }
      const collectDir = async (relDir, shouldInclude) => {
        const absDir = path.resolve(PROJECT_ROOT, relDir);
        let dirEntries;
        try {
          dirEntries = await fs.readdir(absDir, { withFileTypes: true });
        } catch {
          return;
        }
        for (const entry of dirEntries) {
          const childRel = `${relDir}/${entry.name}`;
          if (entry.isDirectory()) {
            await collectDir(childRel, shouldInclude);
          } else if (entry.isFile()) {
            if (shouldInclude && !shouldInclude(childRel)) continue;
            const buf = await fs.readFile(path.resolve(PROJECT_ROOT, childRel));
            zipEntries.push({ name: `${folder}/${childRel}`, content: buf });
          }
        }
      };
      await collectDir("api");
      await collectDir("src");
      await collectDir("scripts");
      await collectDir("public", (relPath) => {
        if (relPath.startsWith("public/assets/aistudio/")) {
          return relPath.toLowerCase().endsWith(".mp3");
        }
        return true;
      });
      try {
        const offlineHtmlBuf = await fs.readFile(
          path.resolve(PROJECT_ROOT, "offline-dist", "SKY1-Bingo-Offline.html")
        );
        zipEntries.push({
          name: `${folder}/offline-dist/SKY1-Bingo-Offline.html`,
          content: offlineHtmlBuf
        });
      } catch {
      }
      try {
        const [users2, transactions, gameControl2, settings] = await Promise.all([
          listManagedUsers(),
          listTransactions(MAX_TRANSACTIONS),
          getGameControl(),
          getUserSettings(GLOBAL_SETTINGS_KEY)
        ]);
        const settingsByUser = await getSettingsBatch(users2.map((u) => u.username));
        const userData = {};
        for (const u of users2) {
          const [cartelas2, deletedIds, ledgerBundle] = await Promise.all([
            listCartelas(u.username),
            listDeletedCardIds(u.username),
            readAndMergeUserLedgerFromDb(u.username)
          ]);
          userData[u.id] = {
            cartelas: cartelas2,
            deletedIds,
            history: ledgerBundle.history,
            dailyLedger: ledgerBundle.dailyLedger,
            settings: settingsByUser.get(u.username) ?? null
          };
        }
        const backupPayload = {
          version: 1,
          exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
          users: users2,
          transactions,
          gameControl: gameControl2,
          settings: settings ?? {},
          userData
        };
        zipEntries.push({
          name: `${folder}/manager-backup.json`,
          content: JSON.stringify(backupPayload, null, 2)
        });
      } catch {
      }
      const startBat = [
        "@echo off",
        "setlocal",
        'cd /d "%~dp0"',
        'if not exist "node_modules" (',
        "  echo Installing dependencies...",
        "  call npm install",
        ")",
        'if not exist "dist" (',
        "  echo Building SKY1 Bingo...",
        "  call npm run build",
        ")",
        "echo Starting SKY1 Bingo Online Server on http://localhost:3000 ...",
        'start "" "http://localhost:3000"',
        "call npm start",
        ""
      ].join("\r\n");
      const deployReadme = [
        "SKY1 Bingo \u2014 FULL ONLINE Application Source & Backup Package",
        "============================================================",
        "",
        "\u1260\u12CD\u1235\u1321 \u12EB\u1209\u1275 (Included):",
        "- \u1219\u1209 \u12A6\u1295\u120B\u12ED\u1295 \u1236\u122D\u1235 \u12AE\u12F5 (React + Vite + Express + PostgreSQL + Firebase)",
        "- \u130C\u1219 (/)\u1363 \u121B\u1293\u1300\u122D (/m)\u1363 \u12AB\u122D\u1274\u120B \u121B\u12E8\u1275 (/cards)",
        "- \u1201\u1209\u121D 76 \u12E8\u12F5\u121D\u133D \u1245\u1302\u12CE\u127D (public/assets/aistudio/*.mp3)",
        "- 800 \u12CB\u1293 \u12AB\u122D\u1274\u120B\u12CE\u127D (sky-cartelas-seed.json)",
        "- \u12E8\u1201\u1209\u121D \u1270\u1320\u1243\u121A\u12CE\u127D\u1363 \u1263\u120B\u1295\u1236\u127D \u12A5\u1293 \u12AB\u122D\u1274\u120B\u12CE\u127D \u1263\u12AB\u1355 (manager-backup.json)",
        "- \u12A6\u134D\u120B\u12ED\u1295 HTML \u1218\u1235\u122A\u12EB (scripts/build-offline.mjs + offline-dist/)",
        "",
        "Render / Railway / VPS \u120B\u12ED \u1208\u121B\u1235\u1290\u1233\u1275 (Online Hosting):",
        "1. ZIP \u134B\u12ED\u1209\u1295 Extract \u12EB\u12F5\u122D\u1309 \u12A5\u1293 \u12C8\u12F0 GitHub \u12ED\u132B\u1291\u1362",
        "2. Build Command:  npm install && npm run build",
        "3. Start Command:  npm start",
        "4. Environment Variables (\u12A8 .env.example \u12ED\u1218\u120D\u12A8\u1271):",
        "   NODE_ENV=production",
        "   SQL_HOST=<your-postgres-host>",
        "   SQL_DB_NAME=<your-db-name>",
        "   SQL_USER=<your-db-user>",
        "   SQL_PASSWORD=<your-db-password>",
        "5. \u1233\u12ED\u1271 \u12A8\u1270\u12A8\u1348\u1270 \u1260\u128B\u120B /m (Manager) \u1308\u1265\u1270\u12CD:",
        "   Settings -> User control -> Restore \u12E8\u121A\u1208\u12CD\u1295 \u1260\u1218\u132B\u1295 manager-backup.json \u12ED\u121D\u1228\u1321\u1362",
        "",
        "\u12AE\u121D\u1352\u12CD\u1270\u122D \u120B\u12ED \u1260\u1230\u122D\u1268\u122D \u1208\u121B\u1235\u1290\u1233\u1275 (Local Server):",
        "1. Node.js (v20+) \u1218\u132B\u1291\u1295 \u12EB\u1228\u130B\u130D\u1321 \u12A5\u1293 .env \u134B\u12ED\u120D \u12EB\u12D8\u130B\u1301\u1362",
        "2. Start-Online-Server.bat \u12E8\u121A\u1208\u12CD\u1295 \u1201\u1208\u1274 \u12ED\u132B\u1291 (\u12C8\u12ED\u121D npm install && npm run build && npm start)\u1362",
        "   Game: http://localhost:3000   |   Manager: http://localhost:3000/m",
        ""
      ].join("\r\n");
      zipEntries.push({ name: `${folder}/Start-Online-Server.bat`, content: startBat });
      zipEntries.push({ name: `${folder}/README-DEPLOY.txt`, content: deployReadme });
      const zipBuf = buildZipBuffer(zipEntries);
      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Disposition", 'attachment; filename="SKY1-Bingo-Online-Full.zip"');
      res.setHeader("Content-Length", String(zipBuf.length));
      res.setHeader("Cache-Control", "no-store");
      res.send(zipBuf);
    } catch {
      res.status(500).json({ error: "Failed to build online full application package." });
    }
  });
  app2.get("/api/manager/project-handoff", requireManagerAuth, async (_req, res) => {
    try {
      const handoffPath = path.resolve(PROJECT_ROOT, "PROJECT_HANDOFF.md");
      const content = await fs.readFile(handoffPath, "utf-8");
      res.setHeader("Content-Type", "text/markdown; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="PROJECT_HANDOFF.md"');
      res.setHeader("Cache-Control", "no-store");
      res.send(content);
    } catch {
      res.status(404).json({ error: "PROJECT_HANDOFF.md not found." });
    }
  });
  app2.post("/api/manager/restore", requireManagerAuth, async (req, res) => {
    const body = req.body;
    if (!body || typeof body !== "object" || !Array.isArray(body.users)) {
      res.status(400).json({ error: "Invalid backup file format." });
      return;
    }
    const incomingUsers = body.users.filter(
      (u) => Boolean(
        u && typeof u === "object" && typeof u.id === "string" && /^[a-zA-Z0-9_-]{3,80}$/.test(u.id) && typeof u.username === "string" && /^[a-z0-9_.-]{2,32}$/.test(u.username) && typeof u.passwordHash === "string" && typeof u.passwordSalt === "string"
      )
    );
    try {
      for (const u of incomingUsers) {
        await upsertManagedUserForRestore(u);
      }
      if (Array.isArray(body.transactions)) {
        const validTx = [];
        for (const rawTx of body.transactions) {
          const tx = rawTx;
          if (tx && typeof tx.id === "string" && typeof tx.userId === "string" && typeof tx.username === "string" && (tx.type === "credit" || tx.type === "deduct" || tx.type === "game_fee") && typeof tx.amount === "number" && Number.isFinite(tx.amount) && typeof tx.balanceAfter === "number" && Number.isFinite(tx.balanceAfter) && typeof tx.createdAt === "string") {
            validTx.push(tx);
          }
        }
        await upsertTransactionsBulk(validTx.slice(0, MAX_TRANSACTIONS));
      }
      if (body.gameControl && typeof body.gameControl === "object") {
        const gc = body.gameControl;
        await saveGameControl({
          globalLocked: Boolean(gc.globalLocked),
          notice: typeof gc.notice === "string" ? gc.notice.slice(0, 200) : "",
          updatedAt: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      const globalSettingsPatch = sanitizeSettingsPatch(body.settings);
      if (Object.keys(globalSettingsPatch).length > 0) {
        await mergeUserSettings(GLOBAL_SETTINGS_KEY, globalSettingsPatch);
      }
      const rawUserData = body.userData && typeof body.userData === "object" ? body.userData : {};
      for (const u of incomingUsers) {
        const entry = rawUserData[u.id];
        if (!entry || typeof entry !== "object") continue;
        const record = entry;
        if (Array.isArray(record.cartelas)) {
          const validCartelas = record.cartelas.filter(isValidCartela);
          if (validCartelas.length > 0) {
            await upsertCartelasBulk(u.username, validCartelas);
            await saveCartelasMeta(u.username, { initialized: true });
          }
        }
        if (Array.isArray(record.deletedIds)) {
          const validDeleted = record.deletedIds.filter(
            (id) => typeof id === "string" && id.length > 0 && id.length <= 120
          );
          if (validDeleted.length > 0) {
            await addDeletedCardIds(u.username, validDeleted.slice(0, MAX_DELETED_TOMBSTONES));
          }
        }
        const incomingHistory = Array.isArray(record.history) ? record.history.filter(isValidHistoryEntry).map((e) => ({
          ...e,
          username: u.username,
          operatorUserId: u.id
        })) : [];
        if (incomingHistory.length > 0) {
          await upsertGameHistoryBulk(u.username, incomingHistory);
        }
        const incomingDailyLedger = Object.values(sanitizeDailyLedgerMap(record.dailyLedger));
        if (incomingDailyLedger.length > 0) {
          await upsertDailyLedgerMonotonicBulk(u.username, incomingDailyLedger);
        }
        const uSettings = sanitizeSettingsPatch(record.settings);
        if (Object.keys(uSettings).length > 0) {
          await mergeUserSettings(u.username, uSettings);
        }
      }
      res.json({ restoredUsers: incomingUsers.length });
    } catch {
      res.status(500).json({ error: "Failed to restore manager backup." });
    }
  });
  app2.get("/api/operator/status", async (_req, res) => {
    try {
      const [userCount, gameControl2] = await Promise.all([
        countManagedUsers(),
        getGameControl()
      ]);
      res.json({
        accountsRequired: userCount > 0,
        globalLocked: gameControl2.globalLocked,
        notice: gameControl2.notice
      });
    } catch {
      res.status(500).json({ error: "Failed to check game access status." });
    }
  });
  app2.post("/api/operator/login", async (req, res) => {
    const rawUsername = typeof req.body?.username === "string" ? req.body.username.trim().toLowerCase() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const remember = Boolean(req.body?.remember);
    if (!rawUsername || !password || password.length > 128) {
      res.status(400).json({ error: "Username and password are required." });
      return;
    }
    try {
      const [userCount, user, gameControl2] = await Promise.all([
        countManagedUsers(),
        getManagedUserByUsername(rawUsername),
        getGameControl()
      ]);
      if (userCount === 0) {
        res.status(401).json({
          error: "No user accounts created on this server yet. Create this user in Account Manager (/manager) first."
        });
        return;
      }
      if (!user || !verifyScryptPassword(password, user.passwordHash, user.passwordSalt)) {
        res.status(401).json({ error: "Invalid username or password." });
        return;
      }
      if (user.status === "blocked") {
        res.status(403).json({
          code: "ACCOUNT_BLOCKED",
          error: "Your account has been blocked by the Account Manager."
        });
        return;
      }
      if (gameControl2.globalLocked) {
        res.status(403).json({
          code: "GAME_LOCKED",
          error: gameControl2.notice || "Game access is currently paused by the Account Manager."
        });
        return;
      }
      const touched = await touchManagedUserLastActive(user.id) ?? user;
      const token = signSessionToken({
        role: "operator",
        userId: user.id,
        username: user.username
      });
      if (remember) {
        setOperatorSessionCookie(req, res, token);
      } else {
        clearOperatorSessionCookie(req, res);
      }
      res.json({
        token,
        user: sanitizeUserForClient(touched),
        gameControl: gameControl2
      });
    } catch {
      res.status(500).json({ error: "Failed to sign in." });
    }
  });
  app2.post("/api/operator/logout", (req, res) => {
    const { viaCookie, csrfValid } = extractOperatorAuthToken(req);
    if (viaCookie && !csrfValid) {
      res.status(403).json({ error: "Cross-site request rejected." });
      return;
    }
    clearOperatorSessionCookie(req, res);
    res.json({ ok: true });
  });
  app2.get("/api/operator/me", async (req, res) => {
    const { token, viaCookie } = extractOperatorAuthToken(req);
    const payload = verifySessionToken(token);
    if (!payload || payload.role !== "operator" || !payload.userId) {
      res.status(401).json({ error: "Operator session expired." });
      return;
    }
    try {
      const [user, gameControl2] = await Promise.all([
        getManagedUserById(payload.userId),
        getGameControl()
      ]);
      if (!user) {
        res.status(401).json({ error: "Account no longer exists." });
        return;
      }
      if (user.status === "blocked") {
        res.status(403).json({
          code: "ACCOUNT_BLOCKED",
          error: "Your account has been blocked by the Account Manager.",
          user: sanitizeUserForClient(user)
        });
        return;
      }
      const refreshedToken = signSessionToken({
        role: "operator",
        userId: user.id,
        username: user.username
      });
      if (viaCookie) {
        setOperatorSessionCookie(req, res, refreshedToken);
      }
      res.json({
        token: refreshedToken,
        user: sanitizeUserForClient(user),
        gameControl: gameControl2
      });
    } catch {
      res.status(500).json({ error: "Failed to verify operator session." });
    }
  });
  app2.post("/api/operator/start-round", async (req, res) => {
    const { token, csrfValid } = extractOperatorAuthToken(req);
    if (!csrfValid) {
      res.status(403).json({ error: "Cross-site request rejected." });
      return;
    }
    const payload = verifySessionToken(token);
    if (!payload || payload.role !== "operator" || !payload.userId) {
      res.status(401).json({ error: "Please sign in with your operator account." });
      return;
    }
    const cardCount = Number(req.body?.cardCount);
    const stakeAmount = Number(req.body?.stakeAmount);
    const commissionPercent = Number(req.body?.commissionPercent);
    if (!Number.isInteger(cardCount) || cardCount < 1 || cardCount > 500 || !Number.isFinite(stakeAmount) || stakeAmount < 0 || !Number.isFinite(commissionPercent) || commissionPercent < 0 || commissionPercent > 100) {
      res.status(400).json({ error: "Invalid round parameters." });
      return;
    }
    const grossBet = roundBirr2(cardCount * stakeAmount);
    const houseFee = roundBirr2(grossBet * commissionPercent / 100);
    try {
      const outcome = await chargeOperatorRoundTx({
        userId: payload.userId,
        grossBet,
        houseFee,
        cardCount,
        stakeAmount,
        commissionPercent,
        txId: `tx-${Date.now()}-${crypto2.randomBytes(3).toString("hex")}`
      });
      if (outcome.status !== 200) {
        res.status(outcome.status).json({
          error: outcome.error,
          code: "code" in outcome ? outcome.code : void 0,
          user: "user" in outcome ? sanitizeUserForClient(outcome.user) : void 0
        });
        return;
      }
      res.json({
        user: sanitizeUserForClient(outcome.user),
        chargedFee: outcome.chargedFee
      });
    } catch {
      res.status(500).json({ error: "Failed to authorize game round." });
    }
  });
  app2.get("/api/public/cards/:username", async (req, res) => {
    const rawUsername = (req.params.username || "").trim().toLowerCase();
    if (!/^[a-z0-9_.-]{2,32}$/.test(rawUsername)) {
      res.status(400).json({ error: "Invalid username." });
      return;
    }
    try {
      const user = await getManagedUserByUsername(rawUsername);
      if (!user) {
        res.status(404).json({ error: "Card list not found." });
        return;
      }
      const [cartelas2, userSettings2, globalSettings] = await Promise.all([
        listCartelas(user.username),
        getUserSettings(user.username),
        getUserSettings(GLOBAL_SETTINGS_KEY)
      ]);
      const brandName = typeof userSettings2?.brandName === "string" && userSettings2.brandName.trim() || typeof globalSettings?.brandName === "string" && globalSettings.brandName.trim() || "Sky1";
      res.json({
        brandName,
        username: user.username,
        cartelas: cartelas2.map((c) => ({
          id: c.id,
          cardNumber: c.cardNumber,
          columns: c.columns,
          createdAt: c.createdAt
        }))
      });
    } catch {
      res.status(500).json({ error: "Failed to load public card list." });
    }
  });
  const safeJsonForInlineScript = (data) => JSON.stringify(data).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
  const buildPersonalizedOfflineHtml = async (req) => {
    const offlineHtmlPath = path.resolve(PROJECT_ROOT, "offline-dist", "SKY1-Bingo-Offline.html");
    let html = await fs.readFile(offlineHtmlPath, "utf-8");
    let slug = "sky1";
    let brandName = "SKY1";
    const { token, csrfValid } = extractOperatorAuthToken(req);
    const payload = csrfValid ? verifySessionToken(token) : null;
    if (payload?.role === "operator" && payload.userId) {
      try {
        const user = await getManagedUserById(payload.userId);
        if (user && user.status !== "blocked") {
          const [cartelas2, displayUserId, userSettings2, globalDefaults] = await Promise.all([
            listCartelas(user.username),
            ensureUniqueDisplayUserId(user.username),
            getUserSettings(user.username),
            getUserSettings(GLOBAL_SETTINGS_KEY)
          ]);
          const mergedSettings = {
            ...globalDefaults ?? {},
            ...userSettings2 ?? {},
            userId: displayUserId
          };
          if (typeof mergedSettings.brandName === "string" && mergedSettings.brandName.trim()) {
            brandName = mergedSettings.brandName.trim();
          }
          const profileData = {
            username: user.username,
            displayName: user.displayName || user.username,
            userId: displayUserId,
            balance: user.balance > 0 ? user.balance : 1e5,
            gamesCount: user.gamesCount ?? 0,
            settings: mergedSettings
          };
          html = html.replace(
            /\/\*SKY1_PROFILE_START\*\/[\s\S]*?\/\*SKY1_PROFILE_END\*\//,
            () => `/*SKY1_PROFILE_START*/window.__SKY1_OFFLINE_PROFILE__ = ${safeJsonForInlineScript(profileData)};/*SKY1_PROFILE_END*/`
          );
          if (cartelas2.length > 0) {
            html = html.replace(
              /\/\*SKY1_CARTELAS_START\*\/[\s\S]*?\/\*SKY1_CARTELAS_END\*\//,
              () => `/*SKY1_CARTELAS_START*/window.__SKY1_OFFLINE_SEED_CARTELAS__ = ${safeJsonForInlineScript(cartelas2)};/*SKY1_CARTELAS_END*/`
            );
          }
          slug = user.username.replace(/[^a-z0-9_-]/gi, "").slice(0, 24) || "sky1";
        }
      } catch {
      }
    }
    return { html, slug, brandName };
  };
  app2.get("/api/offline-html", async (req, res) => {
    try {
      const { html, slug } = await buildPersonalizedOfflineHtml(req);
      const filename = slug === "sky1" ? "SKY1-Bingo-Offline.html" : `${slug}-bingo-offline.html`;
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      res.setHeader("Cache-Control", "no-store");
      res.send(html);
    } catch {
      res.status(404).json({
        error: "Offline HTML file has not been built yet. Run npm run build:offline first."
      });
    }
  });
  app2.get("/api/offline-zip", async (req, res) => {
    try {
      const { html, slug, brandName } = await buildPersonalizedOfflineHtml(req);
      const folderName = "SKY1-Bingo-Offline";
      const zipFilename = slug === "sky1" ? "SKY1-Bingo-Offline.zip" : `${slug}-bingo-offline.zip`;
      const launcherBat = [
        "@echo off",
        "setlocal",
        'set "TARGET=%~dp0SKY1-Bingo-Offline.html"',
        'if exist "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" (',
        '  start "" "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" "%TARGET%"',
        "  exit /b 0",
        ")",
        'if exist "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe" (',
        '  start "" "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe" "%TARGET%"',
        "  exit /b 0",
        ")",
        'if exist "%LocalAppData%\\Google\\Chrome\\Application\\chrome.exe" (',
        '  start "" "%LocalAppData%\\Google\\Chrome\\Application\\chrome.exe" "%TARGET%"',
        "  exit /b 0",
        ")",
        'start "" "%TARGET%"',
        ""
      ].join("\r\n");
      const readmeTxt = [
        `${brandName} Bingo \u2014 Offline Package`,
        "====================================",
        "",
        "\u12A0\u1320\u1243\u1240\u121D (Amharic):",
        "1. \u12ED\u1205\u1295 ZIP \u134B\u12ED\u120D Extract (Unzip) \u12EB\u12F5\u122D\u1309\u1362",
        "2. \u12AE\u121D\u1352\u12CD\u1270\u122D \u120B\u12ED\u1361 Start-SKY1-Offline.bat \u12C8\u12ED\u121D SKY1-Bingo-Offline.html \u12E8\u121A\u1208\u12CD\u1295 \u1201\u1208\u1274 \u12ED\u132B\u1291\u1362",
        "3. \u1235\u120D\u12AD \u120B\u12ED\u1361 SKY1-Bingo-Offline.html \u12E8\u121A\u1208\u12CD\u1295 \u1260 Chrome \u1265\u122B\u12CD\u12D8\u122D \u12ED\u12AD\u1348\u1271\u1362",
        "4. \u12A2\u1295\u1270\u122D\u1294\u1275 \u12A0\u12EB\u1235\u1348\u120D\u130D\u121D \u2014 \u1201\u1209\u121D \u12AB\u122D\u1274\u120B\u12CE\u127D \u12A5\u1293 \u12E8\u12F5\u121D\u133D \u1245\u1302\u12CE\u127D \u1260\u12CD\u1235\u1321 \u12A0\u1209\u1362",
        "",
        "How to Use (English):",
        "1. Extract (unzip) this archive to any folder.",
        "2. On Windows PC: double-click Start-SKY1-Offline.bat (or SKY1-Bingo-Offline.html).",
        "3. On Android/iPhone: open SKY1-Bingo-Offline.html in Chrome or your browser.",
        "4. Works 100% offline with all cartelas and caller voices embedded.",
        ""
      ].join("\r\n");
      const zipBuf = buildZipBuffer([
        { name: `${folderName}/SKY1-Bingo-Offline.html`, content: html },
        { name: `${folderName}/Start-SKY1-Offline.bat`, content: launcherBat },
        { name: `${folderName}/README.txt`, content: readmeTxt }
      ]);
      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Disposition", `attachment; filename="${zipFilename}"`);
      res.setHeader("Content-Length", String(zipBuf.length));
      res.setHeader("Cache-Control", "no-store");
      res.send(zipBuf);
    } catch {
      res.status(404).json({
        error: "Offline package could not be built. Run npm run build:offline first."
      });
    }
  });
  return app2;
}
async function startServer() {
  const app2 = createApiApp();
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app2.use(vite.middlewares);
  } else {
    const distDir = path.resolve(PROJECT_ROOT, "dist");
    const distIndexPath = path.join(distDir, "index.html");
    const setNoCacheHeaders = (res) => {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
      res.setHeader("Pragma", "no-cache");
      res.setHeader("Expires", "0");
      res.setHeader("Surrogate-Control", "no-store");
    };
    app2.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          const base = path.basename(filePath);
          if (base === "index.html" || base === "sw.js" || base.startsWith("workbox-") || base.endsWith(".webmanifest") || base.endsWith(".html")) {
            setNoCacheHeaders(res);
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          }
        }
      })
    );
    app2.get(["/manager", "/manager/*", "/m", "/m/*"], async (_req, res) => {
      try {
        const rawHtml = await fs.readFile(distIndexPath, "utf-8");
        let managerHtml = rawHtml.replace(/<title>.*?<\/title>/i, "<title>SKY1 Manager</title>").replace(/href="\/manifest\.webmanifest"/gi, 'href="/manager.webmanifest"').replace(/href="\/apple-touch-icon\.png"/gi, 'href="/manager-apple-touch-icon.png"').replace(/href="\/icon\.svg"/gi, 'href="/manager-icon.svg"').replace(
          /<meta name="apple-mobile-web-app-title" content="[^"]*"\s*\/?>/i,
          '<meta name="apple-mobile-web-app-title" content="SKY1 Manager" />'
        ).replace(
          /<meta name="theme-color" content="[^"]*"\s*\/?>/i,
          '<meta name="theme-color" content="#2563eb" />'
        ).replace(
          /<meta property="og:title" content="[^"]*"\s*\/?>/i,
          '<meta property="og:title" content="SKY1 Manager" />'
        );
        if (!managerHtml.includes("/manager.webmanifest")) {
          managerHtml = managerHtml.replace(
            /<\/head>/i,
            '  <link rel="manifest" href="/manager.webmanifest" />\n  </head>'
          );
        }
        setNoCacheHeaders(res);
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.send(managerHtml);
      } catch {
        setNoCacheHeaders(res);
        res.sendFile(distIndexPath);
      }
    });
    app2.get(["/cards", "/cards/*"], async (_req, res) => {
      try {
        const rawHtml = await fs.readFile(distIndexPath, "utf-8");
        let cardsHtml = rawHtml.replace(/<title>.*?<\/title>/i, "<title>Sky1 cards</title>").replace(/href="\/manifest\.webmanifest"/gi, 'href="/cards.webmanifest"').replace(/href="\/apple-touch-icon\.png"/gi, 'href="/cards-apple-touch-icon.png"').replace(/href="\/icon\.svg"/gi, 'href="/cards-icon.svg"').replace(
          /<meta name="apple-mobile-web-app-title" content="[^"]*"\s*\/?>/i,
          '<meta name="apple-mobile-web-app-title" content="Sky1 cards" />'
        ).replace(
          /<meta name="theme-color" content="[^"]*"\s*\/?>/i,
          '<meta name="theme-color" content="#1c1c1c" />'
        ).replace(
          /<meta property="og:title" content="[^"]*"\s*\/?>/i,
          '<meta property="og:title" content="Sky1 cards" />'
        );
        if (!cardsHtml.includes("/cards.webmanifest")) {
          cardsHtml = cardsHtml.replace(
            /<\/head>/i,
            '  <link rel="manifest" href="/cards.webmanifest" />\n  </head>'
          );
        }
        setNoCacheHeaders(res);
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.send(cardsHtml);
      } catch {
        setNoCacheHeaders(res);
        res.sendFile(distIndexPath);
      }
    });
    app2.get("*", (_req, res) => {
      setNoCacheHeaders(res);
      res.sendFile(distIndexPath);
    });
  }
  app2.listen(PORT, "0.0.0.0", () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}
if (!process.env.VERCEL) {
  startServer().catch((err) => {
    console.error("Failed to start server:", err);
    process.exit(1);
  });
}

// scripts/vercel-api.ts
var app = createApiApp();
var vercel_api_default = app;
export {
  vercel_api_default as default
};

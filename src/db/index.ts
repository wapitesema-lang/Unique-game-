import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

function getPoolConfig() {
  const connectionString = process.env['DATABASE_URL']?.trim();
  const sslMode = process.env['SQL_SSL']?.trim().toLowerCase();
  const max = process.env['VERCEL'] ? 5 : 10;

  if (connectionString) {
    return {
      connectionString,
      ssl: sslMode === 'false' ? undefined : { rejectUnauthorized: false },
      max,
      connectionTimeoutMillis: 15000,
    };
  }

  return {
    host: process.env['SQL_HOST'],
    user: process.env['SQL_USER'],
    password: process.env['SQL_PASSWORD'],
    database: process.env['SQL_DB_NAME'],
    ...(sslMode === 'true' ? { ssl: { rejectUnauthorized: false } } : {}),
    max,
    connectionTimeoutMillis: 15000,
  };
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(getPoolConfig());

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });

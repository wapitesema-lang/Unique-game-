import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

const databaseUrl = process.env['DATABASE_URL']?.trim();
const sslMode = process.env['SQL_SSL']?.trim().toLowerCase();

function getDbCredentials() {
  if (databaseUrl) {
    let url = databaseUrl;
    if (sslMode !== 'false' && !/[?&]sslmode=/i.test(url)) {
      url += `${url.includes('?') ? '&' : '?'}sslmode=require`;
    }
    return { url };
  }

  const sqlHost = process.env['SQL_HOST'];
  const sqlDbName = process.env['SQL_DB_NAME'];
  const user = process.env['SQL_ADMIN_USER'] || process.env['SQL_USER'];
  const password = process.env['SQL_ADMIN_PASSWORD'] || process.env['SQL_PASSWORD'];

  if (!sqlHost) throw new Error('SQL_HOST (or DATABASE_URL) must be set in environment variables.');
  if (!sqlDbName) throw new Error('SQL_DB_NAME (or DATABASE_URL) must be set in environment variables.');
  if (!user) throw new Error('SQL_ADMIN_USER (or SQL_USER / DATABASE_URL) must be set in environment variables.');
  if (!password) throw new Error('SQL_ADMIN_PASSWORD (or SQL_PASSWORD / DATABASE_URL) must be set in environment variables.');

  return {
    host: sqlHost,
    user,
    password,
    database: sqlDbName,
    ssl: sslMode === 'true' ? { rejectUnauthorized: false } : false,
  };
}

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: getDbCredentials(),
  verbose: true,
});

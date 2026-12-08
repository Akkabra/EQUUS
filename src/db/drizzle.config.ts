import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

const connectionUrl =
  process.env.DATABASE_URL ||
  process.env.POSTGRES_URL ||
  process.env.POSTGRES_PRISMA_URL ||
  process.env.STORAGE_DATABASE_URL ||
  process.env.STORAGE_POSTGRES_URL ||
  process.env.STORAGE_URL;

const sqlHost = process.env.SQL_HOST;
const sqlDbName = process.env.SQL_DB_NAME;
const user = process.env.SQL_ADMIN_USER || process.env.SQL_USER;
const password = process.env.SQL_ADMIN_PASSWORD || process.env.SQL_PASSWORD;

const dbCredentials = connectionUrl
  ? {
      url: connectionUrl,
    }
  : (() => {
      if (!sqlHost || !sqlDbName || !user || !password) {
        throw new Error(
          'Define DATABASE_URL (o POSTGRES_URL) o las variables SQL_HOST, SQL_DB_NAME, SQL_ADMIN_USER y SQL_ADMIN_PASSWORD.'
        );
      }
      return {
        host: sqlHost,
        user,
        password,
        database: sqlDbName,
        ssl: false as const,
      };
    })();

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials,
  verbose: true,
});

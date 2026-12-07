import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

const sqlHost = process.env.SQL_HOST || process.env.DB_HOST;
const sqlPort = Number(process.env.SQL_PORT || process.env.DB_PORT || 5432);
const sqlDbName = process.env.SQL_DB_NAME || process.env.DB_DATABASE;
const user = process.env.SQL_ADMIN_USER || process.env.DB_USERNAME;
const password = process.env.SQL_ADMIN_PASSWORD || process.env.DB_PASSWORD;

if (!sqlHost) {
  throw new Error('DB_HOST (or SQL_HOST) must be set in environment variables.');
}
if (!sqlDbName) {
  throw new Error(
    'DB_DATABASE (or SQL_DB_NAME) must be set in environment variables.'
  );
}
if (!user) {
  throw new Error(
    'DB_USERNAME (or SQL_ADMIN_USER) must be set in environment variables.'
  );
}
if (!password) {
  throw new Error(
    'DB_PASSWORD (or SQL_ADMIN_PASSWORD) must be set in environment variables.'
  );
}

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: {
    host: sqlHost,
    port: sqlPort,
    user: user,
    password: password,
    database: sqlDbName,
    ssl: process.env.SQL_SSL === 'true' || process.env.DB_SSL === 'true',
  },
  verbose: true,
});

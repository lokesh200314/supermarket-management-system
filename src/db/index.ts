import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env.SQL_HOST || process.env.DB_HOST,
      port: Number(process.env.SQL_PORT || process.env.DB_PORT || 5432),
      user: process.env.SQL_USER || process.env.DB_USERNAME,
      password: process.env.SQL_PASSWORD || process.env.DB_PASSWORD,
      database: process.env.SQL_DB_NAME || process.env.DB_DATABASE,
      ssl:
        process.env.SQL_SSL === 'true' || process.env.DB_SSL === 'true'
          ? { rejectUnauthorized: false }
          : undefined,
      max: 10,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

export const pool = createPool();
export const db = drizzle(pool, { schema });

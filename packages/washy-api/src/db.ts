import path from 'node:path';
import dotenv from 'dotenv';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import * as schema from 'washy-core/src/db/schema';

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('[washy-api] Falta DATABASE_URL en entorno o .env raíz.');
}

function shouldUseSsl(url: string): boolean {
  if (process.env.PGSSLMODE === 'disable') return false;
  if (process.env.PGSSLMODE === 'require') return true;
  return (
    url.includes('proxy.rlwy.net') ||
    url.includes('railway.app') ||
    url.includes('sslmode=require')
  );
}

function buildPoolConfig(url: string) {
  const useSsl = shouldUseSsl(url);
  let normalizedUrl = url;
  if (useSsl) {
    try {
      const parsed = new URL(url);
      parsed.searchParams.delete('sslmode');
      normalizedUrl = parsed.toString();
    } catch {
      // keep raw URL if not parseable
    }
  }
  return {
    connectionString: normalizedUrl,
    ssl: useSsl ? { rejectUnauthorized: false } : false,
    max: 10,
  };
}

export const pool = new Pool(buildPoolConfig(connectionString));

export const db = drizzle(pool, { schema });

import path from 'node:path';
import { Pool } from 'pg';
import dotenv from 'dotenv';

/**
 * Migraciones aditivas e idempotentes para PostgreSQL (Railway / local).
 */
export async function runMigrations(pool: Pool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE,
      google_sub TEXT UNIQUE,
      household_id TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    ALTER TABLE users ADD COLUMN IF NOT EXISTS email TEXT UNIQUE;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub TEXT UNIQUE;

    CREATE TABLE IF NOT EXISTS user_settings (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      default_washer_mins INTEGER NOT NULL DEFAULT 30,
      auto_done_days_threshold INTEGER NOT NULL DEFAULT 3,
      nagging_profile TEXT NOT NULL DEFAULT 'MEDIUM'
    );

    CREATE TABLE IF NOT EXISTS wash_rules (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      water_temp TEXT NOT NULL DEFAULT 'WARM',
      cycle_type TEXT NOT NULL DEFAULT 'EXPRESS',
      base_duration_mins INTEGER NOT NULL DEFAULT 30
    );

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      color_hex TEXT,
      default_wash_rule_id TEXT REFERENCES wash_rules(id)
    );

    CREATE TABLE IF NOT EXISTS garments (
      id TEXT PRIMARY KEY,
      category_id TEXT REFERENCES categories(id),
      photo_uri TEXT,
      has_print BOOLEAN NOT NULL DEFAULT FALSE,
      is_delicate_blend BOOLEAN NOT NULL DEFAULT FALSE,
      custom_wash_rule_id TEXT REFERENCES wash_rules(id),
      metadata JSONB
    );

    CREATE TABLE IF NOT EXISTS batches (
      id TEXT PRIMARY KEY,
      status TEXT NOT NULL DEFAULT 'BACKLOG',
      priority_score INTEGER NOT NULL DEFAULT 0,
      owner_id TEXT REFERENCES users(id),
      handler_id TEXT REFERENCES users(id),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      metadata JSONB
    );

    CREATE TABLE IF NOT EXISTS batch_categories (
      batch_id TEXT NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
      category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
      PRIMARY KEY (batch_id, category_id)
    );

    CREATE TABLE IF NOT EXISTS batch_events (
      id TEXT PRIMARY KEY,
      batch_id TEXT NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL,
      from_status TEXT,
      to_status TEXT,
      actor_id TEXT REFERENCES users(id),
      metadata JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id),
      activity_name TEXT NOT NULL,
      weight INTEGER NOT NULL,
      logged_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS notification_logs (
      id TEXT PRIMARY KEY,
      batch_id TEXT NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      scheduled_for TIMESTAMPTZ NOT NULL,
      delivered_at TIMESTAMPTZ,
      status TEXT NOT NULL DEFAULT 'PENDING'
    );

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      endpoint TEXT NOT NULL UNIQUE,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      user_agent TEXT,
      device_label TEXT,
      enabled BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_used_at TIMESTAMPTZ
    );

    ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS device_label TEXT;
    ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS enabled BOOLEAN NOT NULL DEFAULT TRUE;

    CREATE TABLE IF NOT EXISTS google_calendar_connections (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      refresh_token TEXT NOT NULL,
      access_token TEXT,
      expires_at TIMESTAMPTZ,
      scope TEXT,
      calendar_id TEXT NOT NULL DEFAULT 'primary',
      event_tag TEXT,
      enabled BOOLEAN NOT NULL DEFAULT TRUE,
      last_synced_at TIMESTAMPTZ,
      last_error TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    ALTER TABLE google_calendar_connections ADD COLUMN IF NOT EXISTS event_tag TEXT;
  `);
}

function shouldUseSsl(connectionString: string): boolean {
  if (process.env.PGSSLMODE === 'disable') return false;
  if (process.env.PGSSLMODE === 'require') return true;
  return (
    connectionString.includes('proxy.rlwy.net') ||
    connectionString.includes('railway.app') ||
    connectionString.includes('sslmode=require')
  );
}

function buildPoolConfig(connectionString: string) {
  const useSsl = shouldUseSsl(connectionString);
  let normalizedUrl = connectionString;
  if (useSsl) {
    try {
      const parsed = new URL(connectionString);
      parsed.searchParams.delete('sslmode');
      normalizedUrl = parsed.toString();
    } catch {
      // keep raw URL if not parseable
    }
  }
  return {
    connectionString: normalizedUrl,
    ssl: useSsl ? { rejectUnauthorized: false } : false,
  };
}

const isDirectRun =
  typeof process.argv[1] === 'string' &&
  path.basename(process.argv[1]).startsWith('migrate');

if (isDirectRun) {
  dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error('[washy-core:migrate] Falta DATABASE_URL en entorno/.env');
    process.exit(1);
  }

  const pool = new Pool(buildPoolConfig(connectionString));

  runMigrations(pool)
    .then(async () => {
      const res = await pool.query(
        `SELECT COUNT(*)::int AS count FROM information_schema.tables WHERE table_schema = 'public'`
      );
      console.log(`[washy-core:migrate] OK — tablas públicas vigentes: ${res.rows[0]?.count ?? 0}`);
      await pool.end();
    })
    .catch(async (err) => {
      console.error('[washy-core:migrate] ERROR:', err instanceof Error ? err.message : err);
      await pool.end().catch(() => {});
      process.exit(1);
    });
}

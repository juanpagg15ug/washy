import path from 'node:path';
import { Pool } from 'pg';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { eq } from 'drizzle-orm';
import dotenv from 'dotenv';
import * as schema from './schema';

export const DEFAULT_LOCAL_USER_ID = 'local-user-default';

export async function runSeed(db: NodePgDatabase<typeof schema>): Promise<void> {
  const canonicalRules = [
    {
      id: 'rule-express',
      name: 'Rápido tibio',
      waterTemp: 'WARM' as const,
      cycleType: 'EXPRESS' as const,
      baseDurationMins: 30,
    },
    {
      id: 'rule-delicate',
      name: 'Delicado frío',
      waterTemp: 'COLD' as const,
      cycleType: 'DELICATE' as const,
      baseDurationMins: 20,
    },
    {
      id: 'rule-heavy',
      name: 'Pesado tibio',
      waterTemp: 'WARM' as const,
      cycleType: 'HEAVY' as const,
      baseDurationMins: 45,
    },
  ];

  for (const rule of canonicalRules) {
    await db
      .insert(schema.washRules)
      .values(rule)
      .onConflictDoNothing({ target: schema.washRules.id });
  }

  const canonicalCategories = [
    {
      id: 'cat-tech',
      name: 'Ropa deportiva (Gym / Sintético)',
      colorHex: '#1F6E68',
      defaultWashRuleId: 'rule-express',
    },
    {
      id: 'cat-soft',
      name: 'Ropa suave (Algodón / Playeras / Ropa interior)',
      colorHex: '#2B7A62',
      defaultWashRuleId: 'rule-delicate',
    },
    {
      id: 'cat-armor',
      name: 'Ropa resistente (Jeans / Toallas / Sábanas)',
      colorHex: '#5C554C',
      defaultWashRuleId: 'rule-heavy',
    },
  ];

  for (const cat of canonicalCategories) {
    await db
      .insert(schema.categories)
      .values(cat)
      .onConflictDoNothing({ target: schema.categories.id });
    await db
      .update(schema.categories)
      .set({
        name: cat.name,
        colorHex: cat.colorHex,
        defaultWashRuleId: cat.defaultWashRuleId,
      })
      .where(eq(schema.categories.id, cat.id));
  }

  await db
    .insert(schema.users)
    .values({
      id: DEFAULT_LOCAL_USER_ID,
      name: 'Usuario Local',
    })
    .onConflictDoNothing({ target: schema.users.id });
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
  path.basename(process.argv[1]).startsWith('seed');

if (isDirectRun) {
  dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error('[washy-core:seed] Falta DATABASE_URL en entorno/.env');
    process.exit(1);
  }

  const pool = new Pool(buildPoolConfig(connectionString));
  const db = drizzle(pool, { schema });

  runSeed(db)
    .then(async () => {
      console.log('[washy-core:seed] OK — reglas y categorías listas en PostgreSQL');
      await pool.end();
    })
    .catch(async (err) => {
      console.error('[washy-core:seed] ERROR:', err instanceof Error ? err.message : err);
      await pool.end().catch(() => {});
      process.exit(1);
    });
}

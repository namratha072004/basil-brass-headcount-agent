import type { Sql } from "./sql";
import { MIGRATIONS, SCHEMA_SQL } from "./schema";

export type { Sql } from "./sql";

const g = globalThis as unknown as { __bbDb?: Promise<Sql> };

async function open(): Promise<Sql> {
  const url = process.env.DATABASE_URL;
  let sql: Sql;
  if (url) {
    const { createPg } = await import("./pg");
    sql = createPg(url);
  } else {
    // Fail loudly on a serverless host: a local file database would silently lose data there.
    if (process.env.VERCEL) throw new Error("DATABASE_URL is not set. Set the Supabase pooler connection string in the Vercel env vars.");
    const { createPglite } = await import("./pglite");
    const { mkdirSync } = await import("node:fs");
    mkdirSync(".data", { recursive: true });
    sql = createPglite(".data/pglite");
  }
  await ensureSchema(sql);
  return sql;
}

/** Run the schema only when it is missing: the production app role has no CREATE right (least privilege), the tables come from the migration. */
async function ensureSchema(sql: Sql) {
  const r = await sql.query<{ t: string | null }>("select to_regclass('public.audit_log')::text as t");
  if (!r[0]?.t) await sql.exec(SCHEMA_SQL);
  for (const m of MIGRATIONS) { try { await sql.exec(m); } catch { /* a role without ALTER rights: the migration was applied by the owner */ } }
}

/** Process-wide database handle (schema is ensured once per process). */
export function getDb(): Promise<Sql> {
  if (!g.__bbDb) {
    g.__bbDb = open().catch((e) => {
      g.__bbDb = undefined;
      throw e;
    });
  }
  return g.__bbDb;
}

/** Fresh in-memory database for tests and evals. */
export async function createTestDb(): Promise<Sql> {
  const { createPglite } = await import("./pglite");
  const sql = createPglite();
  await sql.exec(SCHEMA_SQL);
  return sql;
}

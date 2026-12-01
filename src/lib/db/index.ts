import type { Sql } from "./sql";
import { SCHEMA_SQL } from "./schema";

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
  await sql.exec(SCHEMA_SQL);
  return sql;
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

import { Pool } from "pg";
import type { Sql } from "./sql";

export function createPg(connectionString: string): Sql {
  const pool = new Pool({
    connectionString,
    max: 3,
    connectionTimeoutMillis: 10_000, // fail loudly instead of hanging when the database does not answer
    idleTimeoutMillis: 10_000,
    query_timeout: 30_000,
    statement_timeout: 30_000,
    ssl: process.env.PGSSL === "disable" ? false : { rejectUnauthorized: false },
  });
  const root: Sql = {
    async query(text, params) {
      const r = await pool.query(text, params as any[] | undefined);
      return r.rows as any[];
    },
    async exec(text) {
      await pool.query(text);
    },
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        const t: Sql = {
          async query(text, params) {
            const r = await client.query(text, params as any[] | undefined);
            return r.rows as any[];
          },
          async exec(text) {
            await client.query(text);
          },
          async tx(inner) {
            return inner(t);
          },
        };
        const out = await fn(t);
        await client.query("commit");
        return out;
      } catch (e) {
        await client.query("rollback").catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    },
  };
  return root;
}

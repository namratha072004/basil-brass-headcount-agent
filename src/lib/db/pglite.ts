import { PGlite } from "@electric-sql/pglite";
import type { Sql } from "./sql";

function wrap(db: { query: (t: string, p?: unknown[]) => Promise<{ rows: any[] }>; exec?: (t: string) => Promise<unknown> }, tx: (fn: (t: Sql) => Promise<any>) => Promise<any>, inTx: boolean): Sql {
  const self: Sql = {
    async query(text, params) {
      const r = await db.query(text, params as any[] | undefined);
      return r.rows as any[];
    },
    async exec(text) {
      if (db.exec) await db.exec(text);
      else await db.query(text);
    },
    async tx(fn) {
      return inTx ? fn(self) : tx(fn);
    },
  };
  return self;
}

/** dataDir undefined = in-memory (tests, evals). */
export function createPglite(dataDir?: string): Sql {
  const db = new PGlite(dataDir);
  const root: Sql = wrap(db as any, (fn) => db.transaction(async (t) => fn(wrap(t as any, async (f) => f(root), true))), false);
  return root;
}

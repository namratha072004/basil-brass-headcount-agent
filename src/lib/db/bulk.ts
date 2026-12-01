import type { Sql } from "./sql";

/** One multi-row INSERT instead of N round trips (a 120-guest event must not need ~700 sequential queries). */
export async function bulkInsert(sql: Sql, table: string, cols: string[], rows: unknown[][], tail = ""): Promise<any[]> {
  if (!rows.length) return [];
  const out: any[] = [];
  const per = Math.max(1, Math.floor(30000 / cols.length)); // stay far below the 65,535 parameter limit
  for (let i = 0; i < rows.length; i += per) {
    const chunk = rows.slice(i, i + per);
    const params: unknown[] = [];
    const values = chunk.map((r) => `(${r.map((v) => { params.push(v); return `$${params.length}`; }).join(",")})`).join(",");
    out.push(...(await sql.query(`insert into ${table} (${cols.join(",")}) values ${values} ${tail}`, params)));
  }
  return out;
}

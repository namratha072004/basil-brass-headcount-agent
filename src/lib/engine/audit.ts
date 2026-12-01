import type { Sql } from "../db/sql";

/** Every failure and meaningful action is logged here AND surfaced to the host somewhere (fail loudly). */
export async function audit(sql: Sql, eventPk: string | null, level: "info" | "warn" | "error", type: string, message: string, data?: unknown) {
  await sql.query("insert into audit_log (event_pk, level, type, message, data) values ($1,$2,$3,$4,$5::jsonb)", [
    eventPk,
    level,
    type,
    message,
    data === undefined ? null : JSON.stringify(data),
  ]);
}

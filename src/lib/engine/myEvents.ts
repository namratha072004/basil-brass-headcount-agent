// The events THIS browser uploaded (kept in the my_events cookie: there is no login, so nobody can browse other hosts' events).
import { cookies } from "next/headers";
import type { Sql } from "../db/sql";

export async function myTokens(): Promise<string[]> {
  try { const v = JSON.parse((await cookies()).get("my_events")?.value ?? "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 60) : []; } catch { return []; }
}

export interface MyEvent { id: string; event_id: string; event_name: string; status: string; email_mode: "dry_run" | "live"; dashboard_token: string; started_at: Date; closes_at: Date; venue_capacity: number; guests: number; seats: number }

export async function loadMyEvents(sql: Sql, tokens: string[]): Promise<MyEvent[]> {
  if (!tokens.length) return [];
  const rows = await sql.query<any>(
    `select e.id, e.event_id, e.event_name, e.status, e.email_mode, e.dashboard_token, e.started_at, e.closes_at, e.venue_capacity,
            (select count(*)::int from guests g where g.event_pk = e.id) as guests,
            (select coalesce(sum(g.seats_given), 0)::int from guests g where g.event_pk = e.id) as seats
       from events e where e.dashboard_token = any($1::text[])`, [tokens]);
  const order = new Map(tokens.map((t, i) => [t, i])); // newest first, as stored in the cookie
  return rows.sort((a: any, b: any) => (order.get(a.dashboard_token) ?? 0) - (order.get(b.dashboard_token) ?? 0));
}

// The ONLY clock in the system (D10): an idempotent tick. Reminders, reply processing, window close, outbox drain.
import { MAX_REMINDERS, TICK_LIMITS } from "../config";
import type { Sql } from "../db/sql";
import { dryRunAdapter, type EmailAdapter } from "../email/adapter";
import type { Reader } from "../reader/types";
import * as T from "../templates";
import { bulkInsert } from "../db/bulk";
import { audit } from "./audit";
import { effectiveNow } from "./clock";
import { closeEvent } from "./close";
import { flushOutbox } from "./outbox";
import { processInbound, storeInbound } from "./replies";

export interface TickDeps { sql: Sql; reader: Reader; now: Date; live?: () => Promise<EmailAdapter> }
export interface TickSummary { events: number; replies: number; reminders: number; closed: number; sent: number }

export async function tickEvent(deps: TickDeps, eventPk: string): Promise<{ replies: number; reminders: number; closed: boolean }> {
  const { sql } = deps;
  const [ev] = await sql.query<any>("select * from events where id = $1", [eventPk]);
  if (!ev || ev.status !== "running") return { replies: 0, reminders: 0, closed: false };
  const eff = effectiveNow(deps.now, ev.clock_offset_seconds);

  // 1) replies first, so a guest who just replied is not chased
  if (ev.email_mode === "live" && deps.live) {
    try {
      const ad = await deps.live();
      for (const m of (await ad.fetchInbound?.()) ?? []) await storeInbound(sql, { from: m.from, subject: m.subject, body: m.body, receivedAt: m.receivedAt, messageId: m.messageId, threadId: m.threadId, inReplyTo: m.inReplyTo });
    } catch (e: any) { await audit(sql, eventPk, "error", "inbox_read_failed", String(e.message)); }
  }
  let replies = 0;
  const pending = await sql.query<{ id: string }>(
    "select id from inbound_replies where not processed and (event_pk = $1 or event_pk is null) order by received_at, created_at limit $2", [eventPk, TICK_LIMITS.repliesPerTick]);
  for (const r of pending) { await processInbound({ sql, reader: deps.reader }, r.id); replies++; }
  // Send the guest's follow-up (seat confirmed, clarify, waitlist) right away, not at the end of the tick.
  if (replies) await flushOutbox(sql, { dry_run: dryRunAdapter, live: deps.live }, TICK_LIMITS.sendsPerTick * 2);

  // 2) due reminders (state gates: still silent, not on the do-not-contact list, under the cap)
  let reminders = 0;
  // Set-based (a 120-guest event must not need hundreds of sequential queries): claim all due reminders at once, then one lookup + one bulk insert.
  // ONE reminder per guest per tick: the lowest due one. A late tick must never send reminder 1 and 2 together.
  const claimed = await sql.query<{ guest_pk: string; sequence: number }>(`update scheduled_actions set done = true, done_at = now() where id in (
      select distinct on (guest_pk) id from scheduled_actions where event_pk = $1 and type = 'reminder' and not done and due_at <= $2 order by guest_pk, sequence) returning guest_pk, sequence`, [eventPk, eff]);
  if (claimed.length) {
    reminders = await sql.tx(async (tx) => {
      const gs = await tx.query<any>("select g.id, g.reply_status, g.reminders_sent, c.name, c.email, exists (select 1 from do_not_contact d where d.guest_pk = g.id) as dnc from guests g join guest_contacts c on c.guest_pk = g.id where g.event_pk = $1", [eventPk]);
      const byId = new Map(gs.map((g) => [g.id as string, g]));
      const rows: unknown[][] = [];
      for (const a of claimed) {
        const g = byId.get(a.guest_pk);
        // state gates: still silent, not on the do-not-contact list, under the cap, and this is the next reminder in line
        if (!g || g.reply_status !== "no_reply" || g.dnc || g.reminders_sent >= MAX_REMINDERS || g.reminders_sent >= a.sequence) continue;
        const m = T.reminder({ eventId: ev.event_id, eventName: ev.event_name, guestName: g.name, n: a.sequence });
        rows.push([eventPk, g.id, "reminder", a.sequence, g.email, T.withRef(m.subject, ev.ref_code), m.body, ev.email_mode === "dry_run", `${eventPk}:${g.id}:reminder:${a.sequence}`]);
      }
      const ins = await bulkInsert(tx, "outbox", ["event_pk", "guest_pk", "kind", "sequence", "to_address", "subject", "body", "dry_run", "idempotency_key"], rows, "on conflict (idempotency_key) do nothing returning guest_pk");
      const ids = [...new Set(ins.map((r: any) => String(r.guest_pk)))].filter((x) => /^[0-9a-f-]{36}$/i.test(x));
      if (ids.length) {
        const list = ids.map((x) => `'${x}'`).join(",");
        await tx.query(`update guests set reminders_sent = reminders_sent + 1 where id in (${list})`);
        // keep a full gap between two emails to the same guest, even when this one went out late; drop what no longer fits before the close
        await tx.query(`update scheduled_actions set due_at = greatest(due_at, $2::timestamptz + ($3 * interval '1 minute')) where event_pk = $1 and type = 'reminder' and not done and guest_pk in (${list})`, [eventPk, eff, ev.reminder_gap_minutes]);
        await tx.query(`update scheduled_actions set done = true, done_at = now() where event_pk = $1 and type = 'reminder' and not done and due_at >= $2`, [eventPk, ev.closes_at]);
      }
      return ins.length;
    });
  }

  // 3) window close, only when every reply received before the close has been looked at
  let closed = false;
  if (eff.getTime() >= new Date(ev.closes_at).getTime()) {
    const left = await sql.query("select 1 from inbound_replies where not processed and (event_pk = $1 or event_pk is null) and received_at < $2 limit 1", [eventPk, ev.closes_at]);
    if (!left.length) closed = await closeEvent(sql, eventPk, deps.now);
  }
  return { replies, reminders, closed };
}

export async function tick(deps: TickDeps): Promise<TickSummary> {
  const evs = await deps.sql.query<{ id: string }>("select id from events where status = 'running' order by started_at limit 50");
  const s: TickSummary = { events: evs.length, replies: 0, reminders: 0, closed: 0, sent: 0 };
  for (const e of evs) {
    try {
      const r = await tickEvent(deps, e.id);
      s.replies += r.replies; s.reminders += r.reminders; s.closed += r.closed ? 1 : 0;
    } catch (err: any) {
      await audit(deps.sql, e.id, "error", "tick_failed", String(err?.message ?? err)); // loud, and the next tick resumes
    }
  }
  const f = await flushOutbox(deps.sql, { dry_run: dryRunAdapter, live: deps.live }, TICK_LIMITS.sendsPerTick * 10);
  s.sent = f.sent;
  return s;
}

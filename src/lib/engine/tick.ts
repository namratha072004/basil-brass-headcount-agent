// The ONLY clock in the system (D10): an idempotent tick. Reminders, reply processing, window close, outbox drain.
import { MAX_REMINDERS, TICK_LIMITS } from "../config";
import type { Sql } from "../db/sql";
import { dryRunAdapter, type EmailAdapter } from "../email/adapter";
import type { Reader } from "../reader/types";
import * as T from "../templates";
import { audit } from "./audit";
import { effectiveNow } from "./clock";
import { closeEvent } from "./close";
import { flushOutbox, queueMail } from "./outbox";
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
      for (const m of (await ad.fetchInbound?.()) ?? []) await storeInbound(sql, { from: m.from, subject: m.subject, body: m.body, receivedAt: m.receivedAt, messageId: m.messageId });
    } catch (e: any) { await audit(sql, eventPk, "error", "inbox_read_failed", String(e.message)); }
  }
  let replies = 0;
  const pending = await sql.query<{ id: string }>(
    "select id from inbound_replies where not processed and (event_pk = $1 or event_pk is null) order by received_at, created_at limit $2", [eventPk, TICK_LIMITS.repliesPerTick]);
  for (const r of pending) { await processInbound({ sql, reader: deps.reader }, r.id); replies++; }

  // 2) due reminders (state gates: still silent, not on the do-not-contact list, under the cap)
  let reminders = 0;
  const due = await sql.query<any>("select * from scheduled_actions where event_pk = $1 and type = 'reminder' and not done and due_at <= $2 order by due_at, sequence", [eventPk, eff]);
  for (const a of due) {
    await sql.tx(async (tx) => {
      const claimed = await tx.query("update scheduled_actions set done = true, done_at = now() where id = $1 and not done returning id", [a.id]);
      if (!claimed.length) return;
      const [g] = await tx.query<any>("select g.*, c.name, c.email from guests g join guest_contacts c on c.guest_pk = g.id where g.id = $1 for update", [a.guest_pk]);
      const blocked = await tx.query("select 1 from do_not_contact where guest_pk = $1", [a.guest_pk]);
      if (!g || g.reply_status !== "no_reply" || blocked.length || g.reminders_sent >= MAX_REMINDERS || g.reminders_sent >= a.sequence) return;
      const mail = T.reminder({ eventId: ev.event_id, eventName: ev.event_name, guestName: g.name, n: a.sequence });
      const q = await queueMail(tx, { eventPk, guestPk: g.id, kind: "reminder", sequence: a.sequence, to: g.email, subject: mail.subject, body: mail.body, dryRun: ev.email_mode === "dry_run" });
      if (q) { await tx.query("update guests set reminders_sent = reminders_sent + 1 where id = $1", [g.id]); reminders++; }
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

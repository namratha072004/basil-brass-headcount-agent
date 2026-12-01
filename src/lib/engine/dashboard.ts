import type { Sql } from "../db/sql";
import { allocateSeats } from "../logic/seating";
import { buildTally } from "../logic/tally";
import { effectiveNow } from "./clock";
import { loadGuests, toAlloc } from "./state";

export async function loadDashboard(sql: Sql, ev: any, realNow: Date) {
  const rows = await loadGuests(sql, ev.id);
  const eff = effectiveNow(realNow, ev.clock_offset_seconds);
  const closed = ev.status !== "running";
  // Final headcount PREVIEW: what the list would be if the window closed now (stored values once closed)
  const alloc = toAlloc(rows);
  const seats = closed
    ? rows.map((r) => ({ guestId: r.guest_id, seatStatus: r.seat_status, seatsGiven: r.seats_given, waitlistedPlusOnes: r.waitlisted_plus_ones, vipExtraPlusOnes: r.vip_extra_plus_ones }))
    : allocateSeats(alloc, ev.venue_capacity, true).results;
  const tally = buildTally(alloc, seats as any);
  const counts = {
    guests: rows.length,
    replied: rows.filter((r) => ["coming", "declined", "opted_out"].includes(r.reply_status)).length,
    unclear: rows.filter((r) => r.reply_status === "unclear").length,
    silent: rows.filter((r) => r.reply_status === "no_reply").length,
    waitlisted: rows.filter((r) => r.seat_status === "WAITLISTED").length,
  };
  const [review, late, mailbox, audit, nextDue, approval, escalations, replyCounts] = await Promise.all([
    sql.query<any>("select q.*, g.guest_id from host_review_queue q left join guests g on g.id = q.guest_pk where q.event_pk = $1 order by (q.status = 'open') desc, q.created_at desc", [ev.id]),
    sql.query<any>("select r.*, g.guest_id from inbound_replies r left join guests g on g.id = r.guest_pk where r.event_pk = $1 and r.kind in ('late','after_decline') order by r.received_at desc", [ev.id]),
    sql.query<any>("select o.*, g.guest_id from outbox o left join guests g on g.id = o.guest_pk where o.event_pk = $1 order by o.created_at, o.id", [ev.id]),
    sql.query<any>("select * from audit_log where event_pk = $1 order by id desc limit 60", [ev.id]),
    sql.query<any>("select min(due_at) as d from scheduled_actions where event_pk = $1 and not done", [ev.id]),
    sql.query<any>("select held, hold_note, approved_at, caterer_sent_at, total_sent from approvals where event_pk = $1", [ev.id]),
    sql.query<any>("select e.*, g.guest_id from escalations e join guests g on g.id = e.guest_pk where e.event_pk = $1 order by g.position", [ev.id]),
    sql.query<any>("select guest_pk, count(*)::int as n from inbound_replies where event_pk = $1 and guest_pk is not null group by 1", [ev.id]),
  ]);
  const reminders = await sql.query<any>("select distinct sequence, due_at from scheduled_actions where event_pk = $1 and type = 'reminder' order by due_at", [ev.id]);
  return { rows, eff, tally, counts, review, late, mailbox, audit, nextDue: nextDue[0]?.d ? new Date(nextDue[0].d) : null, approval: approval[0] ?? null, escalations, reminders, replyCounts: new Map(replyCounts.map((r: any) => [r.guest_pk, r.n])) };
}

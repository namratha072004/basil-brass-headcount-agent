// Event State helpers: load guests as allocator input, apply an allocation, send the seat notices (O5, D2, D3).
import type { Sql } from "../db/sql";
import { allocateSeats } from "../logic/seating";
import type { AllocGuest, Person } from "../logic/types";
import * as T from "../templates";
import { queueMail } from "./outbox";

export interface EventRow {
  id: string; event_id: string; event_name: string; venue_capacity: number; host_email: string; caterer_email: string | null;
  status: string; ref_code: string | null; started_at: Date; closes_at: Date; clock_offset_seconds: number; dashboard_token: string; email_mode: "dry_run" | "live";
}
export const getEvent = async (sql: Sql, pk: string) => (await sql.query<EventRow>("select * from events where id = $1", [pk]))[0];

export async function loadGuests(sql: Sql, eventPk: string) {
  const rows = await sql.query<any>(
    `select g.*, c.name, c.email from guests g join guest_contacts c on c.guest_pk = g.id where g.event_pk = $1 order by g.position`, [eventPk]);
  return rows;
}

export function toAlloc(rows: any[]): AllocGuest[] {
  return rows.map((r, i) => ({
    guestId: r.guest_id, vip: r.vip, replyStatus: r.reply_status, plusOnes: r.plus_ones, extraAllowed: r.host_extra_allowed ?? 0,
    people: (r.people ?? []) as Person[], replyTime: r.reply_time ? new Date(r.reply_time) : null, order: i,
  }));
}

/** Recompute seats for the event, store them, and send first-time seat notices and moved-up notices. */
export async function applyAllocation(sql: Sql, ev: EventRow, closed: boolean): Promise<void> {
  const rows = await loadGuests(sql, ev.id);
  const alloc = allocateSeats(toAlloc(rows), ev.venue_capacity, closed);
  const base = { eventId: ev.event_id, eventName: ev.event_name };
  for (const row of rows) {
    const r = alloc.results.find((x) => x.guestId === row.guest_id)!;
    let notice: string = row.notice;
    const dry = ev.email_mode === "dry_run";
    if (row.reply_status === "coming") {
      const send = (kind: any, mail: T.Mail, seq = 1) => queueMail(sql, { eventPk: ev.id, guestPk: row.id, kind, sequence: seq, to: row.email, subject: T.withRef(mail.subject, ev.ref_code), body: mail.body, dryRun: dry });
      if (notice === "none") {
        if (r.seatsGiven > 0 && r.waitlistedPlusOnes > 0) { await send("waitlist_partial", T.waitlistPartial({ ...base, guestName: row.name, waitlisted: r.waitlistedPlusOnes })); notice = "partial"; }
        else if (r.seatsGiven > 0) { await send("seat_confirmed", T.seatConfirmed({ ...base, guestName: row.name, seats: r.seatsGiven, vipExtra: r.vipExtraPlusOnes })); notice = "confirmed"; }
        else { await send("waitlist", T.waitlisted({ ...base, guestName: row.name })); notice = "waitlist"; }
      } else if (r.seatsGiven > row.seats_told && (notice === "waitlist" || notice === "partial")) {
        const [{ n }] = await sql.query<any>("select count(*)::int as n from outbox where guest_pk = $1 and kind = 'moved_up'", [row.id]);
        await send("moved_up", T.movedUp({ ...base, guestName: row.name, onlyPlusOnes: row.seats_told > 0, seats: r.seatsGiven }), n + 1);
        notice = r.waitlistedPlusOnes > 0 ? "partial" : "confirmed";
      }
    }
    // Host call (D4): a VIP asked for more than one plus-one. Tell the host right away, once per count, with what they can do.
    if (row.vip && r.vipExtraPlusOnes > 0 && !row.host_extra_decided) {
      const mail = T.vipExtraDecision({ eventId: ev.event_id, eventName: ev.event_name, guestId: row.guest_id, guestName: row.name, extra: r.vipExtraPlusOnes, seated: r.seatsGiven,
        dashboardUrl: `${(process.env.APP_BASE_URL || "http://localhost:3000").replace(/\/$/, "")}/e/${ev.dashboard_token}?tab=alerts` });
      await queueMail(sql, { eventPk: ev.id, guestPk: null, keySuffix: row.guest_id, kind: "host_decision", sequence: r.vipExtraPlusOnes, to: ev.host_email, subject: T.withRef(mail.subject, ev.ref_code), body: mail.body, dryRun: ev.email_mode === "dry_run" });
    }
    // write only what changed (most guests do not change on any given reply)
    if (row.seat_status !== r.seatStatus || row.seats_given !== r.seatsGiven || row.waitlisted_plus_ones !== r.waitlistedPlusOnes || row.vip_extra_plus_ones !== r.vipExtraPlusOnes || row.seats_told !== r.seatsGiven || row.notice !== notice) {
      await sql.query(
        "update guests set seat_status=$2, seats_given=$3, waitlisted_plus_ones=$4, vip_extra_plus_ones=$5, seats_told=$6, notice=$7 where id=$1",
        [row.id, r.seatStatus, r.seatsGiven, r.waitlistedPlusOnes, r.vipExtraPlusOnes, r.seatsGiven, notice],
      );
    }
  }
}

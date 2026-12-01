import { randomBytes } from "node:crypto";
import type { Sql } from "../db/sql";
import { MAX_REMINDERS } from "../config";
import type { EventInput, GuestInput } from "../intake/validate";
import { audit } from "./audit";

export class EventAlreadyRunningError extends Error {
  constructor(public eventId: string) {
    super(`${eventId} is still running. Wait for it to close, stop it, or tick "replace the running event" on the upload form.`);
  }
}

export interface CreatedEvent {
  pk: string;
  dashboardToken: string;
  startedAt: Date;
  closesAt: Date;
}

const addMinutes = (d: Date, m: number) => new Date(d.getTime() + m * 60_000);

/**
 * Persist a VALIDATED event: event row, guests (no personal data), guest_contacts (name+email, separate),
 * and the timers as due_at rows. Sends nothing (invites are queued by the caller). O16: a still-running
 * event with the same event_id blocks the upload unless replace=true.
 */
export async function createEvent(
  sql: Sql,
  event: EventInput,
  guests: GuestInput[],
  opts: { now: Date; emailMode: "dry_run" | "live"; warnings?: string[]; replaceRunning?: boolean },
): Promise<CreatedEvent> {
  return sql.tx(async (tx) => {
    const running = await tx.query<{ id: string }>("select id from events where event_id = $1 and status = 'running'", [event.eventId]);
    if (running.length) {
      if (!opts.replaceRunning) throw new EventAlreadyRunningError(event.eventId);
      for (const old of running) {
        await tx.query("update events set status = 'superseded' where id = $1", [old.id]);
        await tx.query("update scheduled_actions set done = true, done_at = now() where event_pk = $1 and not done", [old.id]);
        await tx.query("update outbox set status = 'suppressed', error = 'event replaced' where event_pk = $1 and status = 'queued'", [old.id]);
        await audit(tx, old.id, "warn", "event_replaced", `Replaced by a new upload of ${event.eventId}; timers cancelled, nothing was emailed about it.`);
      }
    }

    const token = randomBytes(18).toString("base64url");
    const closesAt = addMinutes(opts.now, event.rsvpWindowMinutes);
    const [row] = await tx.query<{ id: string }>(
      `insert into events (event_id, event_name, venue_capacity, host_email, caterer_email, reminder_gap_minutes, rsvp_window_minutes,
         started_at, closes_at, dashboard_token, email_mode, warnings)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb) returning id`,
      [event.eventId, event.eventName, event.venueCapacity, event.hostEmail, event.catererEmail, event.reminderGapMinutes, event.rsvpWindowMinutes,
        opts.now, closesAt, token, opts.emailMode, JSON.stringify(opts.warnings ?? [])],
    );
    const pk = row!.id;

    for (const [i, g] of guests.entries()) {
      const [gr] = await tx.query<{ id: string }>("insert into guests (event_pk, guest_id, vip, position) values ($1,$2,$3,$4) returning id", [pk, g.guestId, g.vip, i]);
      await tx.query("insert into guest_contacts (guest_pk, name, email) values ($1,$2,$3)", [gr!.id, g.name, g.email]);
      // O11: reminder n is due n gaps after the first email; only reminders strictly before close are scheduled.
      for (let n = 1; n <= MAX_REMINDERS; n++) {
        const due = addMinutes(opts.now, n * event.reminderGapMinutes);
        if (due.getTime() < closesAt.getTime()) {
          await tx.query("insert into scheduled_actions (event_pk, guest_pk, type, sequence, due_at) values ($1,$2,'reminder',$3,$4)", [pk, gr!.id, n, due]);
        }
      }
    }
    await tx.query("insert into scheduled_actions (event_pk, guest_pk, type, sequence, due_at) values ($1,null,'window_close',1,$2)", [pk, closesAt]);
    await audit(tx, pk, "info", "event_created", `Event ${event.eventId} created with ${guests.length} guests; window closes ${closesAt.toISOString()}.`);
    return { pk, dashboardToken: token, startedAt: opts.now, closesAt };
  });
}

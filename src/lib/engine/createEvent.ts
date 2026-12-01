import { randomBytes } from "node:crypto";
import type { Sql } from "../db/sql";
import { MAX_REMINDERS } from "../config";
import type { EventInput, GuestInput } from "../intake/validate";
import { bulkInsert } from "../db/bulk";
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

    // Set-based inserts: a 120-guest file must not need hundreds of sequential round trips (found by the external test run: it timed out).
    const gRows = await bulkInsert(tx, "guests", ["event_pk", "guest_id", "vip", "position"], guests.map((g, i) => [pk, g.guestId, g.vip, i]), "returning id, guest_id");
    const idOf = new Map<string, string>(gRows.map((r: any) => [r.guest_id as string, r.id as string]));
    await bulkInsert(tx, "guest_contacts", ["guest_pk", "name", "email"], guests.map((g) => [idOf.get(g.guestId), g.name, g.email]));
    // O11: reminder n is due n gaps after the first email; only reminders strictly before close are scheduled.
    const actions: unknown[][] = [];
    for (const g of guests) {
      for (let n = 1; n <= MAX_REMINDERS; n++) {
        const due = addMinutes(opts.now, n * event.reminderGapMinutes);
        if (due.getTime() < closesAt.getTime()) actions.push([pk, idOf.get(g.guestId), "reminder", n, due]);
      }
    }
    actions.push([pk, null, "window_close", 1, closesAt]);
    await bulkInsert(tx, "scheduled_actions", ["event_pk", "guest_pk", "type", "sequence", "due_at"], actions);
    await audit(tx, pk, "info", "event_created", `Event ${event.eventId} created with ${guests.length} guests; window closes ${closesAt.toISOString()}.`);
    return { pk, dashboardToken: token, startedAt: opts.now, closesAt };
  });
}

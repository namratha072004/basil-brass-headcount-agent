// Host changes the event rules (venue capacity, reminder gap, RSVP window) while the window is open.
// These three numbers come from the host's Excel file (C4); this is the host correcting them later. Nothing else is editable.
import type { Sql } from "../db/sql";
import { allocateSeats } from "../logic/seating";
import { MAX_REMINDERS } from "../config";
import { audit } from "./audit";
import { effectiveNow } from "./clock";
import { applyAllocation, getEvent, loadGuests, toAlloc } from "./state";

export interface SettingsInput { venueCapacity: number; reminderGapMinutes: number; rsvpWindowMinutes: number }
export type SettingsResult = { ok: true; changed: string[]; warnings: string[] } | { ok: false; errors: string[] };

const whole = (n: unknown) => typeof n === "number" && Number.isInteger(n) && n > 0;
const addMin = (d: Date, m: number) => new Date(d.getTime() + m * 60_000);

export function parseSettings(fd: { get(k: string): unknown }): { ok: true; value: SettingsInput } | { ok: false; errors: string[] } {
  const num = (k: string) => { const s = String(fd.get(k) ?? "").trim(); return /^\d+$/.test(s) ? Number(s) : NaN; };
  const v = { venueCapacity: num("venue_capacity"), reminderGapMinutes: num("reminder_gap_minutes"), rsvpWindowMinutes: num("rsvp_window_minutes") };
  const errors: string[] = [];
  if (!whole(v.venueCapacity)) errors.push("Venue capacity must be a whole number above zero.");
  if (!whole(v.reminderGapMinutes)) errors.push("Reminder gap must be a whole number of minutes above zero.");
  if (!whole(v.rsvpWindowMinutes)) errors.push("RSVP window must be a whole number of minutes above zero.");
  return errors.length ? { ok: false, errors } : { ok: true, value: v };
}

export async function updateSettings(sql: Sql, eventPk: string, input: SettingsInput, realNow: Date): Promise<SettingsResult> {
  const ev: any = await getEvent(sql, eventPk);
  if (!ev) return { ok: false, errors: ["Unknown event."] };
  if (ev.status !== "running") return { ok: false, errors: ["The RSVP window is closed. The rules can only be changed while it is open."] };
  const errors: string[] = [], warnings: string[] = [];
  const { venueCapacity: cap, reminderGapMinutes: gap, rsvpWindowMinutes: win } = input;
  if (win < gap) errors.push(`The RSVP window (${win} min) is shorter than the reminder gap (${gap} min), so no reminder could ever be sent.`);
  if (win > 120) warnings.push(`The window is ${win} minutes. The owner expects a result within two hours.`);

  const rows = await loadGuests(sql, eventPk);
  const vips = rows.filter((r: any) => r.vip).length;
  if (cap < 2 * vips) errors.push(`Capacity is smaller than two seats per VIP: venue capacity is ${cap} but ${vips} VIP${vips === 1 ? "" : "s"} need ${2 * vips} reserved seats.`);
  if (cap !== ev.venue_capacity && !errors.length) {
    // Never take a seat away from a guest who was already told yes.
    const next = allocateSeats(toAlloc(rows), cap, false).results;
    const lost = rows.filter((r: any) => (next.find((x) => x.guestId === r.guest_id)?.seatsGiven ?? 0) < r.seats_given).map((r: any) => r.guest_id);
    if (lost.length) errors.push(`Capacity ${cap} would remove seats already confirmed to ${lost.join(", ")}. Raise it, or deal with those guests yourself first.`);
  }
  const closesAt = addMin(new Date(ev.started_at), win);
  if (closesAt.getTime() <= effectiveNow(realNow, ev.clock_offset_seconds).getTime() && !errors.length) errors.push("That window would already be over. Choose a longer window.");
  if (errors.length) return { ok: false, errors };

  const changed: string[] = [];
  if (cap !== ev.venue_capacity) changed.push(`venue capacity ${ev.venue_capacity} to ${cap}`);
  if (gap !== ev.reminder_gap_minutes) changed.push(`reminder gap ${ev.reminder_gap_minutes} to ${gap} min`);
  if (win !== ev.rsvp_window_minutes) changed.push(`RSVP window ${ev.rsvp_window_minutes} to ${win} min`);
  if (!changed.length) return { ok: true, changed, warnings };

  await sql.tx(async (tx) => {
    await tx.query("update events set venue_capacity=$2, reminder_gap_minutes=$3, rsvp_window_minutes=$4, closes_at=$5 where id=$1", [eventPk, cap, gap, win, closesAt]);
    await tx.query("update scheduled_actions set due_at=$2 where event_pk=$1 and type='window_close' and not done", [eventPk, closesAt]);
    // Reminder n is due n gaps after the first email (O11); only reminders strictly before the close are kept.
    const started = new Date(ev.started_at);
    for (let n = 1; n <= MAX_REMINDERS; n++) {
      const due = addMin(started, n * gap);
      if (due.getTime() < closesAt.getTime()) {
        await tx.query("update scheduled_actions set due_at=$3 where event_pk=$1 and type='reminder' and sequence=$2 and not done", [eventPk, n, due]);
        await tx.query(
          `insert into scheduled_actions (event_pk, guest_pk, type, sequence, due_at)
           select g.event_pk, g.id, 'reminder', $2, $3 from guests g where g.event_pk = $1 and g.reminders_sent < $2
           on conflict do nothing`, [eventPk, n, due]);
      } else {
        await tx.query("update scheduled_actions set done=true, done_at=now() where event_pk=$1 and type='reminder' and sequence=$2 and not done", [eventPk, n]);
      }
    }
    await audit(tx, eventPk, "warn", "settings_changed", `Host changed the rules: ${changed.join("; ")}.`);
  });
  if (cap !== ev.venue_capacity) await applyAllocation(sql, { ...ev, venue_capacity: cap }, false); // more room => waitlisted guests move up and are told
  return { ok: true, changed, warnings };
}

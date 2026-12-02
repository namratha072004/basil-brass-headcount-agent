// Host edits the guest list: remove a guest, add a guest or a VIP, make or unmake a VIP.
// NOT in the case: added for real life (owner request, 2026-12-03). It never sends the final list or anything to the caterer:
// the host still approves exactly as before, and the approval total is read from the guests at that moment.
// Nobody is ever told they were removed (the host does that); a removed guest is treated like a decliner and is never emailed again.
import { MAX_REMINDERS } from "../config";
import type { Sql } from "../db/sql";
import { isEmail } from "../intake/validate";
import { allocateSeats } from "../logic/seating";
import * as T from "../templates";
import { audit } from "./audit";
import { effectiveNow } from "./clock";
import { applyAllocation, loadGuests, toAlloc } from "./state";
import { queueMail } from "./outbox";

export type EditResult = { ok: boolean; message: string };
const CLOSED_MSG = "The caterer has already been told, so the list can no longer be changed.";

const editable = (ev: any) => ev.status === "running" || ev.status === "closed";

/** Would this guest list still fit, and would nobody who already has a seat lose it? */
function checkFit(rows: any[], capacity: number, closed: boolean): string | null {
  const vips = rows.filter((r) => r.vip && !r.removed_by_host).length;
  if (!closed && capacity < 2 * vips) return `Two seats are reserved for every VIP: ${vips} VIP${vips === 1 ? "" : "s"} need ${2 * vips} seats but the venue holds ${capacity}. Raise the capacity in Settings first.`;
  let next;
  try { next = allocateSeats(toAlloc(rows), capacity, closed).results; } catch { return "The venue has no room for that change."; }
  const lost = rows.filter((r) => (next.find((x) => x.guestId === r.guest_id)?.seatsGiven ?? 0) < r.seats_given).map((r) => r.guest_id);
  if (lost.length) return `Not enough room: that would take a confirmed seat from ${lost.join(", ")}. Remove a guest first, or raise the venue capacity in Settings.`;
  return null;
}

export async function removeGuest(sql: Sql, ev: any, guestPk: string): Promise<EditResult> {
  if (ev.status === "approved") return { ok: false, message: CLOSED_MSG };
  if (!editable(ev)) return { ok: false, message: "This event is stopped, so the list cannot be changed." };
  const rows = await loadGuests(sql, ev.id);
  const g = rows.find((r: any) => r.id === guestPk);
  if (!g) return { ok: false, message: "That guest is not on this event." };
  if (g.removed_by_host) return { ok: false, message: `${g.guest_id} was already removed.` };
  await sql.tx(async (tx) => {
    await tx.query(
      `update guests set removed_by_host = true, vip = false, reply_status = 'declined', seat_status = 'DECLINED', seats_given = 0, seats_told = 0,
         waitlisted_plus_ones = 0, vip_extra_plus_ones = 0, plus_ones = 0, people = '[]'::jsonb where id = $1`, [guestPk]);
    await tx.query("insert into do_not_contact (event_pk, guest_pk, reason) values ($1,$2,'declined') on conflict do nothing", [ev.id, guestPk]);
    await tx.query("update scheduled_actions set done = true, done_at = now() where guest_pk = $1 and not done", [guestPk]);
    await tx.query("update outbox set status = 'suppressed', error = 'guest was removed by the host' where guest_pk = $1 and status = 'queued'", [guestPk]);
    await tx.query("update escalations set resolved_at = now(), note = 'removed by host' where guest_pk = $1 and resolved_at is null", [guestPk]);
    await tx.query("update host_review_queue set status = 'resolved', resolved_at = now(), resolution = 'guest removed by host' where guest_pk = $1 and status = 'open'", [guestPk]);
    await audit(tx, ev.id, "warn", "guest_removed", `Host removed ${g.guest_id} from the guest list${g.vip ? " (a VIP)" : ""}.`);
  });
  await applyAllocation(sql, ev, ev.status === "closed"); // freed seats move waitlisted guests up (and they are told)
  return { ok: true, message: `${g.guest_id} (${g.name}) was removed. Nothing was sent to them: please tell them yourself. Freed seats went to the waitlist.` };
}

export async function addGuest(sql: Sql, ev: any, input: { name: string; email: string; vip: boolean }, realNow: Date): Promise<EditResult> {
  if (ev.status !== "running") return { ok: false, message: ev.status === "approved" ? CLOSED_MSG : "The RSVP window is closed, so nobody new can be invited. You can still remove guests." };
  const name = input.name.trim().slice(0, 120), email = input.email.trim();
  if (!name) return { ok: false, message: "Enter the guest's name." };
  if (!isEmail(email)) return { ok: false, message: `"${email}" is not a valid email address.` };
  const rows = await loadGuests(sql, ev.id);
  const same = rows.find((r: any) => String(r.email).trim().toLowerCase() === email.toLowerCase());
  if (same) return { ok: false, message: `${email} is already on the list as ${same.guest_id}${same.removed_by_host ? " (removed earlier)" : ""}.` };
  const taken = new Set(rows.map((r: any) => r.guest_id));
  let n = 1; while (taken.has(`H${String(n).padStart(2, "0")}`)) n++;
  const guestId = `H${String(n).padStart(2, "0")}`; // H = added by the host
  if (input.vip) {
    const probe = { guest_id: guestId, vip: true, reply_status: "no_reply", plus_ones: 0, people: [], reply_time: null, seats_given: 0, host_extra_allowed: 0 };
    const why = checkFit([...rows, probe], ev.venue_capacity, false);
    if (why) return { ok: false, message: why };
  }
  const eff = effectiveNow(realNow, ev.clock_offset_seconds), closesAt = new Date(ev.closes_at);
  const position = rows.reduce((m: number, r: any) => Math.max(m, r.position), -1) + 1;
  const pk = await sql.tx(async (tx) => {
    const [g] = await tx.query<{ id: string }>("insert into guests (event_pk, guest_id, vip, position) values ($1,$2,$3,$4) returning id", [ev.id, guestId, input.vip, position]);
    await tx.query("insert into guest_contacts (guest_pk, name, email) values ($1,$2,$3)", [g!.id, name, email]);
    for (let k = 1; k <= MAX_REMINDERS; k++) {
      const due = new Date(eff.getTime() + k * ev.reminder_gap_minutes * 60_000);
      if (due.getTime() < closesAt.getTime()) await tx.query("insert into scheduled_actions (event_pk, guest_pk, type, sequence, due_at) values ($1,$2,'reminder',$3,$4) on conflict do nothing", [ev.id, g!.id, k, due]);
    }
    const m = T.invite({ eventId: ev.event_id, eventName: ev.event_name, guestName: name });
    await queueMail(tx, { eventPk: ev.id, guestPk: g!.id, kind: "invite", sequence: 1, to: email, subject: T.withRef(m.subject, ev.ref_code), body: m.body, dryRun: ev.email_mode === "dry_run" });
    await audit(tx, ev.id, "info", "guest_added", `Host added ${guestId}${input.vip ? " as a VIP" : ""}; an invite was queued.`);
    return g!.id;
  });
  void pk;
  if (input.vip) await applyAllocation(sql, ev, false);
  return { ok: true, message: `${guestId} (${name}) was added${input.vip ? " as a VIP with two reserved seats" : ""} and invited. Reminders follow the same gap as everyone else.` };
}

export async function setVip(sql: Sql, ev: any, guestPk: string, vip: boolean): Promise<EditResult> {
  if (ev.status !== "running") return { ok: false, message: ev.status === "approved" ? CLOSED_MSG : "VIP seats can only be changed while the RSVP window is open." };
  const rows = await loadGuests(sql, ev.id);
  const g = rows.find((r: any) => r.id === guestPk);
  if (!g || g.removed_by_host) return { ok: false, message: "That guest is not on the list." };
  if (!!g.vip === vip) return { ok: false, message: `${g.guest_id} is already ${vip ? "a VIP" : "a regular guest"}.` };
  const trial = rows.map((r: any) => (r.id === guestPk ? { ...r, vip, host_extra_allowed: 0 } : r));
  const why = checkFit(trial, ev.venue_capacity, false);
  if (why) return { ok: false, message: why };
  await sql.query("update guests set vip = $2, host_extra_allowed = 0, host_extra_decided = false where id = $1", [guestPk, vip]);
  await audit(sql, ev.id, "info", vip ? "vip_added" : "vip_removed", `Host made ${g.guest_id} ${vip ? "a VIP (two seats reserved)" : "a regular guest"}.`);
  await applyAllocation(sql, ev, false);
  return { ok: true, message: `${g.guest_id} (${g.name}) is now ${vip ? "a VIP with two reserved seats" : "a regular guest"}.` };
}

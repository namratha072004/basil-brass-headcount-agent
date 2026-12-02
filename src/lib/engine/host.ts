// Host-side actions (dashboard): simulate a reply (dry_run), resolve review items, escalation handled, actual attendance, stop.
import type { Sql } from "../db/sql";
import { effectiveNow } from "./clock";
import { audit } from "./audit";
import { processInbound, storeInbound } from "./replies";
import type { Reader } from "../reader/types";

export const eventByToken = async (sql: Sql, token: string) => (await sql.query<any>("select * from events where dashboard_token = $1", [token]))[0] ?? null;

/** dry_run only (NOT part of the case): type a guest's reply into the system as if it arrived by email. */
export async function simulateReply(sql: Sql, reader: Reader, ev: any, guestPk: string, text: string, realNow: Date) {
  if (ev.email_mode !== "dry_run") throw new Error("Simulated replies exist only in dry_run mode.");
  const [c] = await sql.query<any>("select email from guest_contacts where guest_pk = $1", [guestPk]);
  if (!c) throw new Error("unknown guest");
  const id = await storeInbound(sql, { from: c.email, subject: `Re: [${ev.event_id}] reply (ref ${ev.ref_code})`, body: text, receivedAt: effectiveNow(realNow, ev.clock_offset_seconds) });
  return processInbound({ sql, reader }, id!, { guestPk });
}

export async function resolveReview(sql: Sql, eventPk: string, id: string, resolution: string) {
  await sql.query("update host_review_queue set status = 'resolved', resolved_at = now(), resolution = $3 where id = $1 and event_pk = $2", [id, eventPk, resolution || "handled by host"]);
  await audit(sql, eventPk, "info", "review_resolved", resolution || "handled by host", { id });
}
export async function resolveEscalation(sql: Sql, eventPk: string, guestPk: string, note: string) {
  await sql.query("update escalations set resolved_at = now(), note = $3 where event_pk = $1 and guest_pk = $2", [eventPk, guestPk, note]);
  await audit(sql, eventPk, "info", "escalation_handled", note || "marked handled by host");
}
export async function setActualAttendance(sql: Sql, eventPk: string, n: number | null) {
  await sql.query("update events set actual_attendance = $2 where id = $1", [eventPk, n]); // O17
}
export async function stopEvent(sql: Sql, eventPk: string) {
  await sql.query("update events set status = 'stopped' where id = $1 and status in ('running','closed')", [eventPk]);
  await sql.query("update scheduled_actions set done = true, done_at = now() where event_pk = $1 and not done", [eventPk]);
  await sql.query("update outbox set status = 'suppressed', error = 'event stopped by host' where event_pk = $1 and status = 'queued'", [eventPk]);
  await audit(sql, eventPk, "warn", "event_stopped", "Host stopped the event: timers cancelled, queued emails suppressed.");
}

/** Host call on a VIP who asked for extra guests: "allow" the extras (if the venue has room and nobody loses a confirmed seat) or "keep" VIP + 1. */
export async function decideVipExtra(sql: Sql, ev: any, guestPk: string, choice: "allow" | "keep"): Promise<{ ok: boolean; message: string }> {
  const { allocateSeats } = await import("../logic/seating");
  const { applyAllocation, loadGuests, toAlloc } = await import("./state");
  if (ev.status !== "running" && ev.status !== "closed") return { ok: false, message: "The caterer has already been told, so this can no longer be changed." };
  const closed = ev.status === "closed";
  const rows = await loadGuests(sql, ev.id);
  const g: any = rows.find((r: any) => r.id === guestPk);
  if (!g || !g.vip || g.reply_status !== "coming") return { ok: false, message: "That guest is not a confirmed VIP." };
  const extraAsked = Math.max(0, g.plus_ones - 1);
  if (extraAsked === 0) return { ok: false, message: "This VIP did not ask for extra guests." };
  const allow = choice === "allow" ? extraAsked : 0;
  const trial = rows.map((r: any) => (r.id === guestPk ? { ...r, host_extra_allowed: allow } : r));
  let next;
  try { next = allocateSeats(toAlloc(trial), ev.venue_capacity, closed).results; } catch { return { ok: false, message: "The venue has no room for the extra guests." }; }
  const vipCount = rows.filter((r: any) => r.vip).length;
  const extraTotal = rows.filter((r: any) => r.vip).reduce((n: number, r: any) => n + Math.max(0, (next.find((x) => x.guestId === r.guest_id)?.seatsGiven ?? 0) - 2), 0);
  if (!closed && ev.venue_capacity - 2 * vipCount - extraTotal < 0) return { ok: false, message: "The venue has no room: every VIP keeps two reserved seats, and allowing this would use another VIP's seats." };
  const lost = rows.filter((r: any) => (next.find((x) => x.guestId === r.guest_id)?.seatsGiven ?? 0) < r.seats_given).map((r: any) => r.guest_id);
  if (lost.length) return { ok: false, message: `Not enough room: allowing this would take a confirmed seat from ${lost.join(", ")}. Raise the venue capacity in Settings first.` };
  await sql.query("update guests set host_extra_allowed = $2, host_extra_decided = true where id = $1", [guestPk, allow]);
  await audit(sql, ev.id, "info", "vip_extra_decided", `${g.guest_id}: host ${choice === "allow" ? `allowed ${allow} extra guest(s)` : "kept VIP + one plus-one"}.`);
  await applyAllocation(sql, ev, closed);
  return { ok: true, message: choice === "allow" ? `Allowed ${allow} extra guest${allow > 1 ? "s" : ""} for ${g.guest_id}. The headcount now includes them.` : `Kept ${g.guest_id} at VIP + one plus-one. Please contact the guest yourself.` };
}

/**
 * Manual close (owner request: event cancelled, or the host changes plans). NOT in the case; added and logged.
 * Reads every reply already received first (nobody who answered is lost), then closes exactly like the normal close:
 * seats released (D3), escalations, ONE Final headcount to the host. The caterer still needs the host's approval.
 */
export async function closeWindowNow(deps: { sql: Sql; reader: Reader; now: Date; live?: () => Promise<any> }, eventPk: string): Promise<{ ok: boolean; message: string }> {
  const { tickEvent } = await import("./tick"); const { closeEvent } = await import("./close"); const { flushOutbox } = await import("./outbox"); const { dryRunAdapter } = await import("../email/adapter");
  const { sql } = deps;
  const [ev] = await sql.query<any>("select * from events where id = $1", [eventPk]);
  if (!ev) return { ok: false, message: "Unknown event." };
  if (ev.status !== "running") return { ok: false, message: "The window is already closed." };
  await tickEvent(deps as any, eventPk); // process the replies already received (and any reminder that is due)
  await audit(sql, eventPk, "warn", "manual_close", "Host closed the RSVP window early.");
  await sql.query("update events set closes_at = $2 where id = $1", [eventPk, effectiveNow(deps.now, ev.clock_offset_seconds)]);
  const closed = await closeEvent(sql, eventPk, deps.now);
  await flushOutbox(sql, { dry_run: dryRunAdapter, live: deps.live }, 200);
  return closed ? { ok: true, message: "The window is closed. The Final headcount was sent to you; the caterer gets nothing until you approve." } : { ok: false, message: "The window was already closing. Nothing changed." };
}

/**
 * A reply we could not match (most often: the guest answered from a different address). The host says which guest it is from,
 * and it is then read exactly like a normal reply (seating re-runs through the same pure function). Allowed while the window is open.
 */
export async function assignUnmatchedReply(deps: { sql: Sql; reader: Reader }, ev: any, replyId: string, choice: { guestPk: string } | "ignore"): Promise<{ ok: boolean; message: string }> {
  const { sql } = deps;
  const [rep] = await sql.query<any>("select * from inbound_replies where id = $1", [replyId]);
  if (!rep || rep.event_pk !== ev.id || !["unmatched", "ambiguous"].includes(rep.kind)) return { ok: false, message: "That reply is not waiting for a decision." };
  const closeReviews = (note: string) => sql.query("update host_review_queue set status = 'resolved', resolved_at = now(), resolution = $3 where event_pk = $1 and reply_id = $2 and status = 'open'", [ev.id, replyId, note]);
  if (choice === "ignore") { await closeReviews("ignored by the host"); await audit(sql, ev.id, "info", "reply_ignored", "Host ignored an unmatched reply."); return { ok: true, message: "Ignored. It was not counted." }; }
  if (ev.status !== "running") return { ok: false, message: "The window is closed, so this reply can no longer be counted." };
  const [g] = await sql.query<any>("select guest_id from guests where id = $1 and event_pk = $2", [choice.guestPk, ev.id]);
  if (!g) return { ok: false, message: "Choose a guest of this event." };
  await sql.query("update inbound_replies set processed = false, kind = 'reply', outcome = null, guest_pk = $2, event_pk = $3 where id = $1", [replyId, choice.guestPk, ev.id]);
  const outcome = await processInbound(deps, replyId, { guestPk: choice.guestPk });
  await closeReviews(`assigned to ${g.guest_id}`);
  await audit(sql, ev.id, "info", "reply_assigned", `Host assigned an unmatched reply to ${g.guest_id}: ${outcome}.`);
  return { ok: true, message: `The reply is now counted as ${g.guest_id}'s answer (${outcome.replace(/_/g, " ")}).` };
}

/** Host says "I have dealt with this" for a VIP extra-guest alert without changing the seats (works after the window closed too). */
export async function markExtraHandled(sql: Sql, eventPk: string, guestPk: string) {
  await sql.query("update guests set host_extra_decided = true where id = $1 and event_pk = $2", [guestPk, eventPk]);
  await audit(sql, eventPk, "info", "vip_extra_handled", "Host marked the VIP extra-guest alert as handled");
}

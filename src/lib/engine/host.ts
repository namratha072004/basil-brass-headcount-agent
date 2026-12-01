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
  await sql.query("update events set status = 'stopped' where id = $1 and status = 'running'", [eventPk]);
  await sql.query("update scheduled_actions set done = true, done_at = now() where event_pk = $1 and not done", [eventPk]);
  await sql.query("update outbox set status = 'suppressed', error = 'event stopped by host' where event_pk = $1 and status = 'queued'", [eventPk]);
  await audit(sql, eventPk, "warn", "event_stopped", "Host stopped the event: timers cancelled, queued emails suppressed.");
}

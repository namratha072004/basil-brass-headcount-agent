import type { Sql } from "../db/sql";

/** Effective "now" for an event. dry_run can advance a virtual clock (events.clock_offset_seconds); live never does. */
export function effectiveNow(realNow: Date, offsetSeconds: number): Date {
  return new Date(realNow.getTime() + offsetSeconds * 1000);
}

/** dry_run only: advance the event clock by N minutes, or to the next due timer. Returns the new offset. */
export async function advanceClock(sql: Sql, eventPk: string, realNow: Date, opts: { minutes?: number; toNextDue?: boolean }): Promise<number> {
  const [ev] = await sql.query<any>("select email_mode, clock_offset_seconds from events where id = $1", [eventPk]);
  if (!ev) throw new Error("unknown event");
  if (ev.email_mode !== "dry_run") throw new Error("The virtual clock exists only in dry_run mode.");
  let offset = ev.clock_offset_seconds as number;
  if (opts.toNextDue) {
    const [n] = await sql.query<any>("select min(due_at) as d from scheduled_actions where event_pk = $1 and not done", [eventPk]);
    if (n?.d) offset = Math.max(offset, Math.ceil((new Date(n.d).getTime() - realNow.getTime()) / 1000) + 1);
  } else if (opts.minutes) {
    offset += Math.round(opts.minutes * 60);
  }
  await sql.query("update events set clock_offset_seconds = $2 where id = $1", [eventPk, offset]);
  return offset;
}

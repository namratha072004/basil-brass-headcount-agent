import { createTestDb, type Sql } from "../src/lib/db";
import { handleUpload } from "../src/lib/engine/upload";
import { storeInbound, processInbound } from "../src/lib/engine/replies";
import { tick } from "../src/lib/engine/tick";
import { effectiveNow } from "../src/lib/engine/clock";
import type { ParsedReply, Reader } from "../src/lib/reader/types";
import { EVENT_HEADER, makeWorkbook, type Cell } from "./helpers";

export const P = (o: Partial<ParsedReply> & { attendance: ParsedReply["attendance"] }): ParsedReply => ({ plus_ones: null, people: [], allergy_unclear: false, speaks_for_others: false, ...o });

/** Scripted reader: reply text -> parsed result, so the engine can be tested with no AI. */
export function scriptedReader(map: Record<string, ParsedReply | "fail">): Reader & { calls: string[] } {
  const calls: string[] = [];
  return {
    name: "scripted", calls,
    async read(text) {
      calls.push(text);
      const v = map[text.trim()];
      if (!v) throw new Error(`scriptedReader has no answer for: ${text}`);
      return v === "fail" ? { status: "unavailable", reason: "scripted failure" } : { status: "ok", parsed: v };
    },
  };
}

export interface World { sql: Sql; t0: Date; reader: ReturnType<typeof scriptedReader>; eventPk: string; clock: { min: number } }

export async function setup(o: { guests?: Cell[][]; event?: Cell[][]; eventHeader?: string[]; replies?: Record<string, ParsedReply | "fail"> } = {}): Promise<World & { r: any }> {
  const sql = await createTestDb();
  const t0 = new Date("2026-12-01T10:00:00Z");
  const r = await handleUpload(sql, makeWorkbook({ guests: o.guests, event: o.event, eventHeader: o.eventHeader ?? (o.event?.[0]?.length === 7 ? [...EVENT_HEADER, "caterer_email"] : undefined) }), { now: t0, emailMode: "dry_run" });
  if (!r.ok) throw new Error("setup upload failed: " + r.errors.join("; "));
  return { sql, t0, reader: scriptedReader(o.replies ?? {}), eventPk: r.eventPk!, clock: { min: 0 }, r };
}

/** Move the virtual clock to minute `min` after the upload and run a tick. */
export async function at(w: World, min: number) {
  w.clock.min = min;
  await w.sql.query("update events set clock_offset_seconds = $2 where id = $1", [w.eventPk, min * 60]);
  return tick({ sql: w.sql, reader: w.reader, now: w.t0 });
}

export async function reply(w: World, guestEmail: string, body: string, min: number, subject = "Re: [EV-01] You are invited") {
  const id = await storeInbound(w.sql, { from: guestEmail, subject, body, receivedAt: effectiveNow(w.t0, min * 60) });
  await w.sql.query("update events set clock_offset_seconds = $2 where id = $1", [w.eventPk, min * 60]);
  return processInbound({ sql: w.sql, reader: w.reader }, id!);
}

export const mails = (w: World, filter = "") => w.sql.query<any>(`select * from outbox where status in ('sent','queued') ${filter} order by created_at, id`);
export const guestMails = async (w: World) => (await mails(w)).filter((m) => m.guest_pk);
export const finalOf = async (w: World) => (await mails(w, "and kind='final_headcount'"))[0];

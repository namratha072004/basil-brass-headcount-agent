// C4 guard (Prompt 2): the uploaded file drives EVERYTHING. Three different generated events run through ONE database;
// no value from any other file may appear in any email, log or dashboard data, and every timer must follow its own file.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { createTestDb } from "../src/lib/db";
import { handleUpload } from "../src/lib/engine/upload";
import { storeInbound, processInbound } from "../src/lib/engine/replies";
import { tick } from "../src/lib/engine/tick";
import { effectiveNow } from "../src/lib/engine/clock";
import { loadDashboard } from "../src/lib/engine/dashboard";
import { makeWorkbook } from "./helpers";
import { P, scriptedReader } from "./engine-helpers";

interface Fx { name: string; id: string; cap: number; gap: number; win: number; host: string; caterer: string | null; tag: string; guests: number; vips: number }
const FX: Fx[] = [
  { name: "Alpha Gala Evening", id: "AL-77", cap: 60, gap: 15, win: 45, host: "host.alpha@alpha-corp.test", caterer: "cater.alpha@alpha-food.test", tag: "alpha", guests: 6, vips: 2 },
  { name: "Bravo Summit Lunch", id: "BR-12", cap: 50, gap: 20, win: 60, host: "host.bravo@bravo-corp.test", caterer: null, tag: "bravo", guests: 8, vips: 0 },
  { name: "Charlie Retreat Brunch", id: "CH-03", cap: 120, gap: 5, win: 10, host: "host.charlie@charlie-corp.test", caterer: "cater.charlie@charlie-food.test", tag: "charlie", guests: 12, vips: 3 },
];
const gName = (f: Fx, i: number) => `${f.tag.toUpperCase()}person${i}`;
const gMail = (f: Fx, i: number) => `${f.tag}.guest${i}@${f.tag}-guests.test`;
const book = (f: Fx) => makeWorkbook({
  guests: Array.from({ length: f.guests }, (_, i) => [`${f.tag.slice(0, 1).toUpperCase()}${i + 1}`, gName(f, i + 1), gMail(f, i + 1), i < f.vips ? "Yes" : "No"]),
  event: [[f.id, f.name, f.cap, f.host, f.gap, f.win, ...(f.caterer ? [f.caterer] : [])]],
  eventHeader: ["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes", ...(f.caterer ? ["caterer_email"] : [])],
});
const markers = (f: Fx) => [f.name, `[${f.id}]`, f.host, ...(f.caterer ? [f.caterer] : []), `${f.tag.toUpperCase()}person`, `${f.tag}-guests.test`];

describe("C4: nothing about an event is hard-coded; the file drives everything", () => {
  it("three different events in one database: no cross-contamination in emails, logs or dashboard data; timing follows each file", async () => {
    const sql = await createTestDb();
    const t0 = new Date("2026-12-01T10:00:00Z");
    const reader = scriptedReader({ "yes with my wife": P({ attendance: "coming", plus_ones: 1, people: [{ diet: "veg", allergy: null }, { diet: "jain", allergy: null }] }), "can't make it": P({ attendance: "declined" }), "maybe": P({ attendance: "unclear" }) });
    const ids: string[] = [];
    for (const f of FX) {
      const r = await handleUpload(sql, book(f), { now: t0, emailMode: "dry_run" });
      expect(r.ok).toBe(true);
      ids.push(r.eventPk!);
    }
    // each event gets its own replies (guest 1: yes+1, guest 2: decline, guest 3: maybe), at minute 1
    for (const [k, f] of FX.entries()) {
      const send = async (i: number, body: string) => { const id = await storeInbound(sql, { from: gMail(f, i), subject: `Re: [${f.id}] hello`, body, receivedAt: effectiveNow(t0, 60) }); await processInbound({ sql, reader }, id!); };
      await send(1, "yes with my wife"); await send(2, "can't make it"); if (f.guests >= 3) await send(3, "maybe");
      void k;
    }
    // run every event's own clock to just past its own close
    for (const m of [5, 10, 15, 20, 30, 40, 45, 60, 61]) {
      await sql.query("update events set clock_offset_seconds = $1", [m * 60]);
      await tick({ sql, reader, now: t0 });
    }

    for (const [k, f] of FX.entries()) {
      const pk = ids[k]!;
      const mail = await sql.query<any>("select * from outbox where event_pk = $1", [pk]);
      const audit = await sql.query<any>("select message, data from audit_log where event_pk = $1", [pk]);
      const dash = JSON.stringify(await loadDashboard(sql, (await sql.query<any>("select * from events where id = $1", [pk]))[0], t0));
      const world = JSON.stringify(mail.map((m) => [m.to_address, m.subject, m.body])) + JSON.stringify(audit) + dash;

      // 1) no value from any OTHER file anywhere
      for (const other of FX.filter((o) => o !== f)) for (const mk of markers(other)) expect(world, `${f.id} leaked "${mk}" from ${other.id}`).not.toContain(mk);
      // 2) this event's own values do appear
      expect(mail.some((m) => m.subject.startsWith(`[${f.id}] `) && m.body.includes(f.name))).toBe(true);
      // 3) every subject starts with this event's own ID
      expect(mail.every((m) => m.subject.startsWith(`[${f.id}] `))).toBe(true);
      // 4) host mails go to this file's host only; caterer only after approval (none yet)
      const hostMail = mail.filter((m) => ["final_headcount", "escalation", "host_notice"].includes(m.kind));
      expect(hostMail.length).toBeGreaterThan(0);
      expect(hostMail.every((m) => m.to_address === f.host)).toBe(true);
      expect(mail.filter((m) => m.kind === "caterer")).toHaveLength(0);
      // 5) timing follows THIS file's gap and window: reminders are only those due strictly before close
      const expectReminders = [1, 2].filter((n) => n * f.gap < f.win).length;
      const silent = f.guests - Math.min(f.guests, 3); // guests 1-3 replied
      const rem = mail.filter((m) => m.kind === "reminder");
      expect(rem.length, `${f.id} reminders`).toBe(expectReminders * silent);
      const sched = await sql.query<any>("select type, sequence, due_at from scheduled_actions where event_pk = $1 and guest_pk is null", [pk]);
      expect(new Date(sched[0].due_at).getTime() - t0.getTime()).toBe(f.win * 60_000);
      // 6) it closed on its own window
      expect((await sql.query<any>("select status from events where id = $1", [pk]))[0].status).toBe("closed");
      // 7) capacity is this file's capacity
      const total = (await sql.query<any>("select coalesce(sum(seats_given),0)::int t from guests where event_pk = $1", [pk]))[0].t;
      expect(total).toBeLessThanOrEqual(f.cap);
    }
  }, 120000);

  it("the source code contains no template/sample/test event values (names, IDs, addresses, numbers as event values)", () => {
    const FORBIDDEN = [/host@example\.com/i, /\bEV-0\d\b/, /\bEV-V\d\b/, /\bEV-X\d\b/, /\bEV-LIVE\d/, /Annual Client Dinner/i, /Neha Joshi/i, /neha\.joshi/i, /@example\.(com|org)/i, /namratha/i, /caterer@/i, /\bcapacity\s*[:=]\s*\d+/i, /reminder_gap_minutes\s*[:=]\s*\d+/i, /rsvp_window_minutes\s*[:=]\s*\d+/i];
    const files: string[] = [];
    const walk = (d: string) => { for (const e of readdirSync(d)) { const p = path.join(d, e); statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx|md|css)$/.test(p) && files.push(p); } };
    walk("src"); walk("prompts");
    const hits: string[] = [];
    for (const f of files) {
      const text = readFileSync(f, "utf8");
      for (const re of FORBIDDEN) { const m = re.exec(text); if (m) hits.push(`${f}: ${m[0]}`); }
    }
    expect(hits).toEqual([]);
  });
});

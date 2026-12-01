import { beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type Sql } from "../src/lib/db";
import { createEvent } from "../src/lib/engine/createEvent";

let sql: Sql;
beforeEach(async () => {
  sql = await createTestDb();
});

const ev = (over: Partial<{ eventId: string; gap: number; win: number }> = {}) => ({
  eventId: over.eventId ?? "EV-01",
  eventName: "Annual Client Dinner",
  venueCapacity: 60,
  hostEmail: "host@example.com",
  catererEmail: null,
  reminderGapMinutes: over.gap ?? 15,
  rsvpWindowMinutes: over.win ?? 45,
});
const guests = [
  { guestId: "G001", name: "Neha Joshi", email: "neha@example.com", vip: true },
  { guestId: "G002", name: "Raj", email: "raj@example.com", vip: false },
];
const now = new Date("2026-12-01T10:00:00Z");

describe("data model + createEvent", () => {
  it("stores guests without personal data and contacts separately", async () => {
    const c = await createEvent(sql, ev(), guests, { now, emailMode: "dry_run" });
    const g = await sql.query("select * from guests where event_pk = $1", [c.pk]);
    expect(g).toHaveLength(2);
    expect(JSON.stringify(g)).not.toContain("neha@example.com");
    expect(JSON.stringify(g)).not.toContain("Neha");
    const contacts = await sql.query("select name, email from guest_contacts");
    expect(contacts).toHaveLength(2);
  });

  it("schedules reminders at gap and 2x gap before close, plus window_close (template: gap 15, window 45)", async () => {
    const c = await createEvent(sql, ev(), guests, { now, emailMode: "dry_run" });
    const rows = await sql.query<{ type: string; sequence: number; due_at: Date; n: number }>(
      "select type, sequence, due_at, count(*)::int as n from scheduled_actions where event_pk = $1 group by type, sequence, due_at order by due_at", [c.pk]);
    expect(rows.map((r) => [r.type, r.sequence, r.due_at.toISOString(), r.n])).toEqual([
      ["reminder", 1, "2026-12-01T10:15:00.000Z", 2],
      ["reminder", 2, "2026-12-01T10:30:00.000Z", 2],
      ["window_close", 1, "2026-12-01T10:45:00.000Z", 1],
    ]);
  });

  it("follows other values (gap 20, window 60) and O11: long gap means fewer than two reminders", async () => {
    const c1 = await createEvent(sql, ev({ eventId: "EV-02", gap: 20, win: 60 }), guests, { now, emailMode: "dry_run" });
    const r1 = await sql.query("select sequence from scheduled_actions where event_pk = $1 and type = 'reminder' and guest_pk is not null", [c1.pk]);
    expect(r1).toHaveLength(4); // 2 guests x reminders at 20 and 40 (60 is not strictly before close)
    const c2 = await createEvent(sql, ev({ eventId: "EV-03", gap: 40, win: 60 }), guests, { now, emailMode: "dry_run" });
    const r2 = await sql.query("select sequence from scheduled_actions where event_pk = $1 and type = 'reminder'", [c2.pk]);
    expect(r2).toHaveLength(2); // only reminder 1 at 40; reminder 2 would be at 80 > close
    expect((await sql.query("select closes_at from events where id = $1", [c1.pk]))[0]!.closes_at.toISOString()).toBe("2026-12-01T11:00:00.000Z");
  });

  it("C4: every upload is a NEW event, even with the same event_id: nothing is shared, blocked or overwritten", async () => {
    const first = await createEvent(sql, ev(), guests, { now, emailMode: "dry_run" });
    const second = await createEvent(sql, ev(), guests, { now, emailMode: "dry_run" });
    expect(second.pk).not.toBe(first.pk);
    expect(second.dashboardToken).not.toBe(first.dashboardToken);
    const st = await sql.query<{ status: string }>("select status from events");
    expect(st.map((s) => s.status)).toEqual(["running", "running"]); // the first one is untouched
    const timers = await sql.query<any>("select event_pk, count(*)::int n from scheduled_actions where not done group by event_pk");
    expect(timers).toHaveLength(2); // each event keeps its own live timers
    const g = await sql.query<any>("select event_pk, count(*)::int n from guests group by event_pk");
    expect(g.map((x) => x.n)).toEqual([2, 2]);
  });

  it("unique guest_id per event and RLS enabled on every table", async () => {
    const c = await createEvent(sql, ev(), guests, { now, emailMode: "dry_run" });
    await expect(sql.query("insert into guests (event_pk, guest_id) values ($1,'G001')", [c.pk])).rejects.toBeTruthy();
    const t = await sql.query<{ relname: string; relrowsecurity: boolean }>(
      "select relname, relrowsecurity from pg_class where relkind = 'r' and relnamespace = 'public'::regnamespace");
    expect(t.length).toBeGreaterThanOrEqual(12);
    expect(t.filter((x) => !x.relrowsecurity)).toEqual([]);
  });
});

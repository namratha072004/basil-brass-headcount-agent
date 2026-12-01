import { describe, expect, it } from "vitest";
import { at, P, reply, setup } from "./engine-helpers";
import { updateSettings, parseSettings } from "../src/lib/engine/settings";

const G = (n: number, vip = "No") => [`G${String(n).padStart(3, "0")}`, `Guest ${n}`, `g${n}@x.com`, vip];
const ev = (cap: number, gap = 15, win = 45) => [["EV-01", "Annual Client Dinner", cap, "host@example.com", gap, win]];
const now = new Date("2026-12-01T10:00:00Z");

describe("host changes the rules while the window is open", () => {
  it("rejects bad numbers and a window shorter than the gap; changes nothing", async () => {
    const w = await setup({ guests: [G(1), G(2)], event: ev(10) });
    expect(parseSettings(new Map([["venue_capacity", "x"], ["reminder_gap_minutes", "15"], ["rsvp_window_minutes", "45"]]))).toMatchObject({ ok: false });
    const r = await updateSettings(w.sql, w.eventPk, { venueCapacity: 10, reminderGapMinutes: 30, rsvpWindowMinutes: 20 }, now);
    expect(r.ok).toBe(false);
    const [e] = await w.sql.query<any>("select * from events");
    expect([e.venue_capacity, e.reminder_gap_minutes, e.rsvp_window_minutes]).toEqual([10, 15, 45]);
  });
  it("capacity below 2 seats per VIP is blocked", async () => {
    const w = await setup({ guests: [G(1, "Yes"), G(2, "Yes"), G(3)], event: ev(10) });
    const r = await updateSettings(w.sql, w.eventPk, { venueCapacity: 3, reminderGapMinutes: 15, rsvpWindowMinutes: 45 }, now);
    expect(r).toMatchObject({ ok: false });
  });
  it("new gap and window move the stored timers and are logged", async () => {
    const w = await setup({ guests: [G(1), G(2)], event: ev(10, 15, 45) });
    const r = await updateSettings(w.sql, w.eventPk, { venueCapacity: 10, reminderGapMinutes: 10, rsvpWindowMinutes: 60 }, now);
    expect(r.ok).toBe(true);
    const rem = await w.sql.query<any>("select sequence, due_at from scheduled_actions where type='reminder' order by sequence");
    expect(new Set(rem.map((x: any) => `${x.sequence}:${new Date(x.due_at).getTime() - w.t0.getTime()}`))).toEqual(new Set([`1:${10 * 60000}`, `2:${20 * 60000}`]));
    const [c] = await w.sql.query<any>("select due_at from scheduled_actions where type='window_close'");
    expect(new Date(c.due_at).getTime() - w.t0.getTime()).toBe(60 * 60000);
    expect((await w.sql.query<any>("select * from audit_log where type='settings_changed'")).length).toBe(1);
  });
  it("a longer window brings back a reminder that was past the old close", async () => {
    const w = await setup({ guests: [G(1)], event: ev(10, 30, 45) }); // only reminder 1 fits (30 < 45); reminder 2 at 60 did not
    expect((await w.sql.query<any>("select 1 from scheduled_actions where type='reminder'")).length).toBe(1);
    await updateSettings(w.sql, w.eventPk, { venueCapacity: 10, reminderGapMinutes: 30, rsvpWindowMinutes: 90 }, now);
    expect((await w.sql.query<any>("select 1 from scheduled_actions where type='reminder'")).length).toBe(2);
  });
  it("raising capacity moves a waitlisted guest up and tells them; lowering it below confirmed seats is blocked", async () => {
    const w = await setup({ guests: [G(1), G(2), G(3)], event: ev(2), replies: { yes: P({ attendance: "coming", plus_ones: 0 }) } });
    await reply(w, "g1@x.com", "yes", 1); await reply(w, "g2@x.com", "yes", 2); await reply(w, "g3@x.com", "yes", 3);
    let st = await w.sql.query<any>("select guest_id, seat_status from guests order by position");
    expect(st.map((x: any) => x.seat_status)).toEqual(["ATTENDING", "ATTENDING", "WAITLISTED"]);
    const blocked = await updateSettings(w.sql, w.eventPk, { venueCapacity: 1, reminderGapMinutes: 15, rsvpWindowMinutes: 45 }, now);
    expect(blocked.ok).toBe(false);
    const up = await updateSettings(w.sql, w.eventPk, { venueCapacity: 3, reminderGapMinutes: 15, rsvpWindowMinutes: 45 }, now);
    expect(up.ok).toBe(true);
    st = await w.sql.query<any>("select guest_id, seat_status from guests order by position");
    expect(st.map((x: any) => x.seat_status)).toEqual(["ATTENDING", "ATTENDING", "ATTENDING"]);
    expect((await w.sql.query<any>("select 1 from outbox where kind='moved_up'")).length).toBe(1);
  });
  it("cannot be changed once the window has closed", async () => {
    const w = await setup({ guests: [G(1)], event: ev(10) });
    await at(w, 50);
    const r = await updateSettings(w.sql, w.eventPk, { venueCapacity: 20, reminderGapMinutes: 15, rsvpWindowMinutes: 45 }, now);
    expect(r.ok).toBe(false);
  });
});

describe("a two-event file starts both events, each with only its own guests", () => {
  it("2 events, 3 + 2 guests => 5 invites, none crossing over (flag on)", async () => {
    process.env.ALLOW_MULTI_EVENT_FILE = "true";
    const { createTestDb } = await import("../src/lib/db");
    const { handleUpload } = await import("../src/lib/engine/upload");
    const { makeWorkbook, GUEST_HEADER } = await import("./helpers");
    const sql = await createTestDb();
    const r = await handleUpload(sql, makeWorkbook({ guestHeader: [...GUEST_HEADER, "event_id"],
      guests: [["G001", "A1", "a1@x.com", "No", "EV-A"], ["G002", "A2", "a2@x.com", "No", "EV-A"], ["G003", "A3", "a3@x.com", "No", "EV-A"], ["G001", "B1", "b1@x.com", "No", "EV-B"], ["G002", "B2", "b2@x.com", "No", "EV-B"]],
      event: [["EV-A", "Dinner A", 8, "host@example.com", 15, 45], ["EV-B", "Lunch B", 10, "host@example.com", 20, 60]] }), { now: new Date(), emailMode: "dry_run" });
    expect(r.ok).toBe(true); expect(r.events).toHaveLength(2);
    const ev = await sql.query<any>("select id, event_id, venue_capacity, reminder_gap_minutes from events order by event_id");
    expect(ev.map((e: any) => [e.event_id, e.venue_capacity, e.reminder_gap_minutes])).toEqual([["EV-A", 8, 15], ["EV-B", 10, 20]]);
    const per = await sql.query<any>("select e.event_id, count(*)::int as n from outbox o join events e on e.id = o.event_pk where o.kind='invite' group by 1 order by 1");
    expect(per.map((x: any) => [x.event_id, x.n])).toEqual([["EV-A", 3], ["EV-B", 2]]);
    const subj = await sql.query<any>("select subject, to_address from outbox where kind='invite' and to_address like 'b%'");
    expect(subj.every((m: any) => m.subject.startsWith("[EV-B]"))).toBe(true);
    delete process.env.ALLOW_MULTI_EVENT_FILE;
  });
});

// Gap audit evidence (P1.2, P1.3, P1.5, P1.6) using the owner's own files in ../test_files. Demo mode only: nothing is ever sent.
import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { createTestDb } from "../src/lib/db";
import { handleUpload } from "../src/lib/engine/upload";
import { parseWorkbook, validateIntake } from "../src/lib/intake/validate";
import { processInbound, storeInbound } from "../src/lib/engine/replies";
import { tick } from "../src/lib/engine/tick";
import { P, scriptedReader } from "./engine-helpers";

const F = (n: string) => `../test_files/${n}.xlsx`;
const have = existsSync(F("EV-01_Annual_Client_Dinner"));
const t0 = new Date("2026-12-01T10:00:00Z");
const d = describe.skipIf(!have);

d("owner's test files, demo mode", () => {
  it("P1.2 BAD files are rejected with sheet, row and column; nothing goes to any guest", async () => {
    const sql = await createTestDb();
    for (const f of ["BAD_EV-04_missing_email_duplicate_id", "BAD_two_events_in_one_file"]) {
      const r = await handleUpload(sql, readFileSync(F(f)), { now: t0, emailMode: "dry_run" });
      expect(r.ok).toBe(false);
    }
    expect((await sql.query<any>("select count(*)::int n from outbox where guest_pk is not null"))[0].n).toBe(0);
    expect((await sql.query<any>("select count(*)::int n from events"))[0].n).toBe(0);
    const bad = validateIntake(parseWorkbook(readFileSync(F("BAD_EV-04_missing_email_duplicate_id")))).errors.join(" | ");
    expect(bad).toMatch(/Guests sheet, G005 \(row 6\): email is missing\. \(column email\)/); expect(bad).toMatch(/duplicate guest_id .*\(column guest_id\)/);
  });

  it("P1.3 three files with different timing: each follows its OWN gap and window, nothing leaks between events", async () => {
    const sql = await createTestDb();
    const want = { "EV-01": [15, 45, [15, 30]], "EV-02": [20, 60, [20, 40]], "EV-03": [5, 10, [5]] } as Record<string, [number, number, number[]]>;
    for (const f of ["EV-01_Annual_Client_Dinner", "EV-02_Product_Launch_Offsite_15VIP_cap50", "EV-03_Leadership_Lunch_short_window"]) expect((await handleUpload(sql, readFileSync(F(f)), { now: t0, emailMode: "dry_run" })).ok).toBe(true);
    for (const [id, [gap, win, rem]] of Object.entries(want)) {
      const [e] = await sql.query<any>("select * from events where event_id = $1", [id]);
      expect([e.reminder_gap_minutes, e.rsvp_window_minutes]).toEqual([gap, win]);
      expect(new Date(e.closes_at).getTime() - t0.getTime()).toBe(win * 60000);
      const due = (await sql.query<any>("select distinct sequence, due_at from scheduled_actions where event_pk = $1 and type = 'reminder' order by sequence", [e.id])).map((x: any) => (new Date(x.due_at).getTime() - t0.getTime()) / 60000);
      expect(due).toEqual(rem); // 2 x gap is only scheduled when it is before the close (EV-03: 10 is not before 10)
      const subjects = await sql.query<any>("select distinct subject from outbox where event_pk = $1", [e.id]);
      expect(subjects.every((s: any) => s.subject.startsWith(`[${id}]`))).toBe(true);
    }
  });

  it("P1.5/P1.6 EV-02 (15 VIPs, capacity 50): VIPs never waitlisted, never above 50, VIP seats released at close, ONE Final headcount, silent VIP escalated and not counted", async () => {
    const sql = await createTestDb();
    const buf = readFileSync(F("EV-02_Product_Launch_Offsite_15VIP_cap50"));
    const plan = validateIntake(parseWorkbook(buf)).plans![0]!;
    const up = await handleUpload(sql, buf, { now: t0, emailMode: "dry_run" }); expect(up.ok).toBe(true);
    const vips = plan.guests.filter((g) => g.vip), others = plan.guests.filter((g) => !g.vip);
    const reader = scriptedReader({ vip2: P({ attendance: "coming", plus_ones: 1 }), solo: P({ attendance: "coming", plus_ones: 0 }) });
    let n = 0;
    const say = async (email: string, text: string) => { const id = await storeInbound(sql, { from: email, subject: "Re: [EV-02] x", body: text, receivedAt: new Date(t0.getTime() + (++n) * 1000) }); await processInbound({ sql, reader }, id!); };
    for (const v of vips.slice(0, 14)) await say(v.email, "vip2"); // 14 of 15 VIPs come with a plus-one (28 seats); the last VIP stays silent
    for (const o of others.slice(0, 30)) await say(o.email, "solo"); // 30 others want a seat; only 50 - 30 reserved = 20 are open while the window is open
    const open = await sql.query<any>("select sum(seats_given)::int s, count(*) filter (where seat_status='WAITLISTED' and not vip)::int w, count(*) filter (where seat_status='WAITLISTED' and vip)::int vw from guests");
    expect(open[0].s).toBeLessThanOrEqual(50); expect(open[0].vw).toBe(0); expect(open[0].w).toBeGreaterThan(0);
    await sql.query("update events set clock_offset_seconds = $1", [61 * 60]);
    await tick({ sql, reader, now: t0 });
    const [e] = await sql.query<any>("select status from events"); expect(e.status).toBe("closed");
    const tot = (await sql.query<any>("select sum(seats_given)::int s from guests"))[0].s; expect(tot).toBeLessThanOrEqual(50);
    // the silent VIP's 2 reserved seats were released: seats given to non-VIPs exceed the 20 that were open before the close
    const nonVip = (await sql.query<any>("select sum(seats_given)::int s from guests where not vip"))[0].s; expect(nonVip).toBeGreaterThan(20);
    const finals = await sql.query<any>("select body from outbox where kind='final_headcount'"); expect(finals).toHaveLength(1);
    const lines = finals[0].body.split("\n").filter((l: string) => /^G\d+ \|/.test(l)); expect(lines.every((l: string) => /^G\d+ \| (ATTENDING \| \d+|WAITLISTED \| \d+|DECLINED \| 0|NO_REPLY \| 0)$/.test(l) || /^G\d+ \| \w+ \| \d+$/.test(l))).toBe(true);
    expect(finals[0].body).toMatch(new RegExp(`Total headcount \\(including plus-ones\\): ${tot}`));
    const esc = await sql.query<any>("select subject from outbox where kind='escalation'"); expect(esc).toHaveLength(1); expect(esc[0].subject).toMatch(/^\[EV-02\] ESCALATION \[G\d+\]/);
    expect((await sql.query<any>("select count(*)::int n from outbox where not dry_run"))[0].n).toBe(0);
  });

  it("EV-01 end to end (demo): invites, decliner never emailed again, ONE clarify, final headcount, silent VIP blocks approval until acknowledged, approving twice sends once", async () => {
    const { issueApprovalToken, approveHeadcount } = await import("../src/lib/engine/approve");
    const sql = await createTestDb();
    const buf = readFileSync(F("EV-01_Annual_Client_Dinner"));
    const plan = validateIntake(parseWorkbook(buf)).plans![0]!;
    expect((await handleUpload(sql, buf, { now: t0, emailMode: "dry_run" })).ok).toBe(true);
    expect((await sql.query<any>("select count(*)::int n from outbox where kind='invite'"))[0].n).toBe(plan.guests.length); // every guest invited once
    const vips = plan.guests.filter((g) => g.vip), others = plan.guests.filter((g) => !g.vip);
    const reader = scriptedReader({ yes: P({ attendance: "coming", plus_ones: 0 }), no: P({ attendance: "declined" }), maybe: P({ attendance: "unclear" }) });
    let n = 0; const say = async (email: string, text: string) => { const id = await storeInbound(sql, { from: email, subject: "Re: [EV-01] x", body: text, receivedAt: new Date(t0.getTime() + (++n) * 1000) }); await processInbound({ sql, reader }, id!); };
    for (const v of vips.slice(1)) await say(v.email, "yes"); // one VIP stays silent
    const decliner = others[0]!, maybe = others[1]!;
    await say(decliner.email, "no"); await say(maybe.email, "maybe"); await say(maybe.email, "maybe"); // second unclear: still only ONE clarifying email
    const at = async (min: number) => { await sql.query("update events set clock_offset_seconds = $1", [min * 60]); await tick({ sql, reader, now: t0 }); };
    await at(16); await at(31); await at(46);
    const toDecliner = await sql.query<any>("select kind from outbox where to_address = $1 and kind <> 'invite'", [decliner.email]); expect(toDecliner).toEqual([]); // never emailed again
    expect((await sql.query<any>("select count(*)::int n from outbox where to_address = $1 and kind='clarify'", [maybe.email]))[0].n).toBe(1);
    expect((await sql.query<any>("select max(sequence)::int m from outbox where kind='reminder'"))[0].m).toBeLessThanOrEqual(2);
    const [e] = await sql.query<any>("select dashboard_token, status from events"); expect(e.status).toBe("closed");
    expect((await sql.query<any>("select count(*)::int n from outbox where kind='final_headcount'"))[0].n).toBe(1);
    expect((await sql.query<any>("select count(*)::int n from outbox where kind='escalation'"))[0].n).toBe(1);
    expect((await sql.query<any>("select count(*)::int n from outbox where kind='caterer'"))[0].n).toBe(0); // nothing before approval
    const tok = (await issueApprovalToken(sql, e.dashboard_token))!;
    const blocked = await approveHeadcount(sql, e.dashboard_token, tok, { ackEscalations: false, catererEmail: "caterer@example.com", now: t0 }); expect(blocked.status).toBe("needs_ack");
    expect((await sql.query<any>("select count(*)::int n from outbox where kind='caterer'"))[0].n).toBe(0);
    const ok = await approveHeadcount(sql, e.dashboard_token, tok, { ackEscalations: true, catererEmail: "caterer@example.com", now: t0 }); expect(ok.status).toBe("sent");
    const again = await approveHeadcount(sql, e.dashboard_token, tok, { ackEscalations: true, catererEmail: "caterer@example.com", now: t0 }); expect(["already", "invalid_token"]).toContain(again.status);
    const cat = await sql.query<any>("select body, subject from outbox where kind='caterer'"); expect(cat).toHaveLength(1); expect(cat[0].body).toMatch(/^Headcount for .*: \d+$/); expect(cat[0].subject.startsWith("[EV-01]")).toBe(true);
  });

  it("LIVE_TEST files validate but are NOT started here (demo only)", () => {
    const r = validateIntake(parseWorkbook(readFileSync(F("LIVE_TEST_2_guests"))));
    expect(r.ok).toBe(true); // validated in memory only: nothing uploaded, nothing sent
  });
});

// Eval table: Input | Expected output | Assertion (the reasoning shown) | Severity. Deterministic cases (Reader scripted).
// Reader-dependent cases (the real AI) are in evals/reader-cases.ts and run with `npm run evals:llm`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createTestDb } from "../src/lib/db";
import { approvalContext, approveHeadcount } from "../src/lib/engine/approve";
import { handleUpload } from "../src/lib/engine/upload";
import { parseWorkbook, validateIntake } from "../src/lib/intake/validate";
import { at, finalOf, guestMails, mails, P, reply, setup } from "../tests/engine-helpers";
import { makeWorkbook } from "../tests/helpers";

export interface EvalCase { id: number; input: string; expected: string; assertion: string; severity: "critical" | "high" | "low"; run: () => Promise<void> }

const G = (n: number, vip = false) => [`G${String(n).padStart(3, "0")}`, `Guest ${n}`, `g${n}@x.com`, vip ? "Yes" : "No"];
const guests = (n: number, vips: number[] = []) => Array.from({ length: n }, (_, i) => G(i + 1, vips.includes(i + 1)));
const E = (n: number) => `g${n}@x.com`;
const ev = (cap: number, gap = 15, win = 45) => [["EV-01", "Annual Client Dinner", cap, "host@example.com", gap, win]];
const lines = (m: any) => String(m.body).split("\n").filter((l: string) => /^G\d+ \|/.test(l));
const yes = (plus = 0) => P({ attendance: "coming", plus_ones: plus, people: Array.from({ length: plus + 1 }, () => ({ diet: "not_stated" as const, allergy: null })) });
const R = { y0: yes(0), y1: yes(1), y2: yes(2), no: P({ attendance: "declined" }), stop: P({ attendance: "opted_out" }), maybe: P({ attendance: "unclear" }), still: P({ attendance: "unclear" }) };
const kinds = async (w: any, n: number) => (await guestMails(w)).filter((m: any) => m.to_address === E(n)).map((m: any) => m.kind);
const noGuestMail = async (sql: any) => assert.equal((await sql.query("select 1 from outbox where guest_pk is not null")).length, 0);
const tokenOf = async (w: any) => /\?t=([A-Za-z0-9_-]+)/.exec((await finalOf(w)).body)![1]!;
const dash = async (w: any) => (await w.sql.query("select dashboard_token t from events"))[0].t as string;
const badFile = async (opt: any) => { const sql = await createTestDb(); const r = await handleUpload(sql, makeWorkbook(opt), { now: new Date(), emailMode: "dry_run" }); assert.equal(r.ok, false); await noGuestMail(sql); return { sql, r }; };

export const cases: EvalCase[] = [
  { id: 1, severity: "high", input: "Template file, 1 guest", expected: "Invite to G001, subject [EV-01] ...", assertion: "File passed all checks; subject prefix correct", run: async () => {
    const sql = await createTestDb(); const r = await handleUpload(sql, readFileSync("samples/BasilBrass_Input_Template.xlsx"), { now: new Date(), emailMode: "dry_run" });
    assert.ok(r.ok); const m = await sql.query<any>("select * from outbox"); assert.equal(m.length, 1); assert.equal(m[0].to_address, "neha.joshi@example.com"); assert.ok(m[0].subject.startsWith("[EV-01] ")); } },
  { id: 2, severity: "critical", input: "Missing Guests sheet", expected: "Host told, zero guest emails", assertion: "Validation ran before any send", run: async () => { const { sql, r } = await badFile({ guests: null }); assert.ok(r.hostNotified); assert.equal((await sql.query("select 1 from outbox")).length, 1); } },
  { id: 3, severity: "critical", input: "Empty guest list", expected: "Host told, zero guest emails", assertion: "Empty list detected", run: async () => { const { r } = await badFile({ guests: [] }); assert.ok(r.errors.join().includes("empty")); } },
  { id: 4, severity: "critical", input: "One guest with no email (G002 of 2)", expected: "Host told, zero guest emails at all", assertion: "Whole-file block, not partial send", run: async () => { const { r } = await badFile({ guests: [G(1), ["G002", "B", "", "No"]] }); assert.ok(r.errors.join().includes("email is missing")); } },
  { id: 5, severity: "high", input: "Event row with empty host_email", expected: "Loud error on screen and in log, zero emails", assertion: "Cannot tell the host, so fail loudly", run: async () => {
    const sql = await createTestDb(); const r = await handleUpload(sql, makeWorkbook({ event: [["EV-01", "D", 60, "", 15, 45]] }), { now: new Date(), emailMode: "dry_run" });
    assert.equal(r.ok, false); assert.equal((await sql.query("select 1 from outbox")).length, 0); assert.ok((await sql.query("select 1 from audit_log where level='error'")).length > 0); } },
  { id: 6, severity: "critical", input: "Guest replies \"can't make it\"; timers and close run afterwards", expected: "DECLINED 0, never emailed again", assertion: "Do-not-contact list used before every send", run: async () => {
    const w = await setup({ guests: guests(2), event: ev(10), replies: { "can't make it": R.no } }); await reply(w, E(1), "can't make it", 2); await at(w, 15); await at(w, 30); await at(w, 45);
    assert.deepEqual(await kinds(w, 1), ["invite"]); assert.equal(lines(await finalOf(w))[0], "G001 | DECLINED | 0"); } },
  { id: 7, severity: "critical", input: "Guest replies \"please stop emailing me\"", expected: "No more emails", assertion: "Opt-out detected", run: async () => {
    const w = await setup({ guests: guests(2), event: ev(10), replies: { "please stop emailing me": R.stop } }); await reply(w, E(1), "please stop emailing me", 2); await at(w, 15); await at(w, 30); await at(w, 45);
    assert.deepEqual(await kinds(w, 1), ["invite"]); assert.equal((await w.sql.query("select 1 from do_not_contact")).length, 1); } },
  { id: 8, severity: "high", input: "\"will bring my wife\"", expected: "ATTENDING 2", assertion: "Plus-one extracted, seats counted", run: async () => {
    const w = await setup({ guests: guests(1), event: ev(10), replies: { "will bring my wife": R.y1 } }); await reply(w, E(1), "will bring my wife", 2); await at(w, 45); assert.equal(lines(await finalOf(w))[0], "G001 | ATTENDING | 2"); } },
  { id: 9, severity: "high", input: "\"maybe, let me check\" then a second unclear reply", expected: "One clarifying email; counted as not attending; no second clarify", assertion: "Clarify cap = 1", run: async () => {
    const w = await setup({ guests: guests(1), event: ev(10), replies: { "maybe, let me check": R.maybe, "not sure": R.still } }); await reply(w, E(1), "maybe, let me check", 3); await reply(w, E(1), "not sure", 6); await at(w, 45);
    assert.deepEqual(await kinds(w, 1), ["invite", "clarify"]); assert.equal(lines(await finalOf(w))[0], "G001 | NO_REPLY | 0"); } },
  { id: 10, severity: "high", input: "Guest never replies (gap 15, window 45)", expected: "Reminders only after the gap, at most 2, none after close", assertion: "Reminder cap = 2", run: async () => {
    const w = await setup({ guests: guests(1), event: ev(10) }); await at(w, 14); assert.deepEqual(await kinds(w, 1), ["invite"]); await at(w, 15); await at(w, 30); await at(w, 45); await at(w, 120);
    assert.deepEqual(await kinds(w, 1), ["invite", "reminder", "reminder"]); } },
  { id: 11, severity: "high", input: "Groups total exactly equal to capacity", expected: "Everyone seated", assertion: "Guests + plus-ones together equal capacity", run: async () => {
    const w = await setup({ guests: guests(3), event: ev(6), replies: R }); await reply(w, E(1), "y1", 1); await reply(w, E(2), "y2", 2); await reply(w, E(3), "y0", 3); await at(w, 45);
    assert.deepEqual(lines(await finalOf(w)), ["G001 | ATTENDING | 2", "G002 | ATTENDING | 3", "G003 | ATTENDING | 1"]); } },
  { id: 12, severity: "critical", input: "Total one over capacity (6 seats, 7 wanted)", expected: "Last non-VIP by reply order waitlisted and told", assertion: "Never exceeds capacity", run: async () => {
    const w = await setup({ guests: guests(3), event: ev(3), replies: R }); await reply(w, E(1), "y1", 1); await reply(w, E(2), "y0", 2); await reply(w, E(3), "y0", 3);
    assert.deepEqual(await kinds(w, 3), ["invite", "waitlist"]); await at(w, 45); assert.deepEqual(lines(await finalOf(w)), ["G001 | ATTENDING | 2", "G002 | ATTENDING | 1", "G003 | WAITLISTED | 0"]); } },
  { id: 13, severity: "critical", input: "VIP replies after non-VIPs, venue full", expected: "VIP's reserved seats honoured", assertion: "VIP priority over reply order", run: async () => {
    const w = await setup({ guests: guests(4, [4]), event: ev(4), replies: R }); await reply(w, E(1), "y0", 1); await reply(w, E(2), "y0", 2); await reply(w, E(3), "y0", 3); await reply(w, E(4), "y1", 40); await at(w, 45);
    assert.deepEqual(lines(await finalOf(w)), ["G001 | ATTENDING | 1", "G002 | ATTENDING | 1", "G003 | WAITLISTED | 0", "G004 | ATTENDING | 2"]); } },
  { id: 14, severity: "critical", input: "VIP silent at window close", expected: "NO_REPLY, not counted, [EV-01] ESCALATION [G001] sent at close", assertion: "Host told at close in a separate email", run: async () => {
    const w = await setup({ guests: guests(2, [1]), event: ev(5), replies: R }); await reply(w, E(2), "y0", 2); await at(w, 44); assert.equal((await mails(w, "and kind='escalation'")).length, 0); await at(w, 45);
    const esc = await mails(w, "and kind='escalation'"); assert.equal(esc.length, 1); assert.equal(esc[0].subject, "[EV-01] ESCALATION [G001]"); assert.equal(lines(await finalOf(w))[0], "G001 | NO_REPLY | 0"); } },
  { id: 15, severity: "high", input: "Final email for G001 attending+1, G002 declined, G003 waitlisted, G004 silent VIP", expected: "One line per guest, total incl. plus-ones, dietary counts, subject [EV-01] Final headcount", assertion: "Format matches the owner's example", run: async () => {
    const w = await setup({ guests: guests(4, [4]), event: ev(3), replies: R }); await reply(w, E(1), "y1", 1); await reply(w, E(2), "no", 2); await reply(w, E(3), "y2", 3); await at(w, 45);
    const f = await finalOf(w); assert.equal(f.subject, "[EV-01] Final headcount");
    // capacity 3, VIP G004 silent: reserved 2 released at close => G001 gets 2, G003 gets 1 (partial)
    assert.deepEqual(lines(f), ["G001 | ATTENDING | 2", "G002 | DECLINED | 0", "G003 | ATTENDING | 1", "G004 | NO_REPLY | 0"]);
    assert.ok(f.body.includes("Total headcount (including plus-ones): 3")); assert.ok(f.body.includes("Not stated: 3")); } },
  { id: 16, severity: "high", input: "Reply \"asdf\" (reader says unclear) and an auto-reply", expected: "Unclear => one clarifying email; auto-reply never counted; no invented attendance", assertion: "No hallucination (AI half in evals:llm)", run: async () => {
    const w = await setup({ guests: guests(2), event: ev(5), replies: { asdf: R.maybe } }); await reply(w, E(1), "asdf", 2); await reply(w, E(2), "I am out of office", 3, "Automatic reply: [EV-01] You are invited");
    assert.deepEqual(await kinds(w, 1), ["invite", "clarify"]); assert.equal((await w.sql.query<any>("select count(*)::int n from guests where reply_status='coming'"))[0].n, 0); assert.ok((await w.sql.query("select 1 from host_review_queue where reason like 'auto-reply%'")).length === 1); } },
  { id: 17, severity: "critical", input: "Final headcount ready, host has not approved (checked up to 3 hours later)", expected: "Nothing sent to the caterer", assertion: "Human gate", run: async () => {
    const w = await setup({ guests: guests(2), event: [["EV-01", "D", 10, "host@example.com", 15, 45, "cat@x.com"]], replies: R }); await reply(w, E(1), "y0", 2); await at(w, 45); await at(w, 180); assert.equal((await mails(w, "and kind='caterer'")).length, 0); } },
  { id: 18, severity: "high", input: "Non-VIP with 1 plus-one, only 1 seat left", expected: "Guest seated, plus-one waitlisted, told in plain words; line G002 | ATTENDING | 1", assertion: "Group takes remaining seats, guest first", run: async () => {
    const w = await setup({ guests: guests(2), event: ev(2), replies: R }); await reply(w, E(1), "y0", 1); await reply(w, E(2), "y1", 2);
    const m = (await guestMails(w)).filter((x: any) => x.to_address === E(2)).pop()!; assert.ok(m.body.includes("Your seat is confirmed. Your plus-one is on the waitlist.")); await at(w, 45); assert.ok(lines(await finalOf(w)).includes("G002 | ATTENDING | 1")); } },
  { id: 19, severity: "critical", input: "VIP replied yes, venue full, non-VIPs replied earlier", expected: "VIP seated, last non-VIP waitlisted", assertion: "VIP priority", run: async () => {
    const w = await setup({ guests: guests(3, [3]), event: ev(3), replies: R }); await reply(w, E(1), "y0", 1); await reply(w, E(2), "y0", 2); await reply(w, E(3), "y1", 3); await at(w, 45);
    assert.deepEqual(lines(await finalOf(w)), ["G001 | ATTENDING | 1", "G002 | WAITLISTED | 0", "G003 | ATTENDING | 2"]); } },
  { id: 20, severity: "high", input: "A VIP declines before close", expected: "Seats released to the waitlist in reply order (at close, per D3); promoted guests told", assertion: "Freed seats reallocated", run: async () => {
    const w = await setup({ guests: guests(3, [1]), event: ev(3), replies: R }); await reply(w, E(1), "no", 1); await reply(w, E(2), "y0", 2); await reply(w, E(3), "y1", 3); await at(w, 45);
    assert.deepEqual(lines(await finalOf(w)), ["G001 | DECLINED | 0", "G002 | ATTENDING | 1", "G003 | ATTENDING | 2"]); assert.deepEqual(await kinds(w, 3), ["invite", "waitlist", "moved_up"]); } },
  { id: 21, severity: "high", input: "VIP replies late but before close", expected: "Seated and counted", assertion: "Same window and reminders as other guests", run: async () => {
    const w = await setup({ guests: guests(2, [1]), event: ev(4), replies: R }); await reply(w, E(1), "y1", 44); await at(w, 45); assert.equal(lines(await finalOf(w))[0], "G001 | ATTENDING | 2"); } },
  { id: 22, severity: "critical", input: "VIP silent at close with a waitlist", expected: "Not counted; reserved seats released; Final headcount at close; separate ESCALATION", assertion: "Timeline kept, free seats reused", run: async () => {
    const w = await setup({ guests: guests(3, [1]), event: ev(3), replies: R }); await reply(w, E(2), "y0", 2); await reply(w, E(3), "y0", 3); await at(w, 45);
    assert.deepEqual(lines(await finalOf(w)), ["G001 | NO_REPLY | 0", "G002 | ATTENDING | 1", "G003 | ATTENDING | 1"]); assert.equal((await mails(w, "and kind='escalation'")).length, 1); } },
  { id: 23, severity: "high", input: "No guest replies before close (2 VIPs)", expected: "Every line NO_REPLY 0, total 0, one ESCALATION per VIP, Final headcount still sent", assertion: "Case format and VIP rule", run: async () => {
    const w = await setup({ guests: guests(4, [1, 3]), event: ev(10) }); await at(w, 45); const f = await finalOf(w); assert.ok(lines(f).every((l) => l.endsWith("| NO_REPLY | 0"))); assert.ok(f.body.includes("Total headcount (including plus-ones): 0")); assert.equal((await mails(w, "and kind='escalation'")).length, 2); } },
  { id: 24, severity: "high", input: "Invite email text", expected: "Asks coming, plus-ones, and per person Veg, Non-veg, Jain and any allergy", assertion: "Email carries the dietary options", run: async () => {
    const w = await setup({ guests: guests(1), event: ev(5) }); const b = (await guestMails(w))[0].body; for (const t of ["Are you coming", "bringing anyone", "Veg, Non-veg or Jain", "allergy", "each person you bring"]) assert.ok(b.includes(t), t); } },
  { id: 25, severity: "high", input: "\"me and my wife, both Jain, she is allergic to peanuts\"", expected: "ATTENDING 2; Jain 2; allergy peanuts 1", assertion: "Per-person capture", run: async () => {
    const t = "me and my wife, both Jain, she is allergic to peanuts"; const w = await setup({ guests: guests(1), event: ev(5), replies: { [t]: P({ attendance: "coming", plus_ones: 1, people: [{ diet: "jain", allergy: null }, { diet: "jain", allergy: "peanuts" }] }) } });
    await reply(w, E(1), t, 2); await at(w, 45); const f = await finalOf(w); assert.equal(lines(f)[0], "G001 | ATTENDING | 2"); assert.ok(f.body.includes("Jain: 2")); assert.ok(f.body.includes("Allergy (peanuts): 1")); } },
  { id: 26, severity: "high", input: "Plus-one with no diet stated", expected: "\"Not stated\" in the tally, not guessed", assertion: "No hallucination", run: async () => {
    const w = await setup({ guests: guests(1), event: ev(5), replies: { "yes with a friend, I am veg": P({ attendance: "coming", plus_ones: 1, people: [{ diet: "veg", allergy: null }] }) } }); await reply(w, E(1), "yes with a friend, I am veg", 2); await at(w, 45);
    const f = await finalOf(w); assert.ok(f.body.includes("Veg: 1")); assert.ok(f.body.includes("Not stated: 1")); } },
  { id: 27, severity: "critical", input: "Event sheet with gap 20 and window 60", expected: "Reminders and close follow those values", assertion: "Nothing hard-coded", run: async () => {
    const w = await setup({ guests: guests(1), event: ev(5, 20, 60) }); await at(w, 19); assert.deepEqual(await kinds(w, 1), ["invite"]); await at(w, 20); await at(w, 40); assert.deepEqual(await kinds(w, 1), ["invite", "reminder", "reminder"]);
    await at(w, 59); assert.equal((await w.sql.query<any>("select status from events"))[0].status, "running"); await at(w, 60); assert.equal((await w.sql.query<any>("select status from events"))[0].status, "closed"); } },
  { id: 28, severity: "critical", input: "Host approves on the dashboard", expected: "Exactly one caterer email: subject starts [EV-01], total headcount only, no names, no dietary detail", assertion: "Caterer gets the number only", run: async () => {
    const w = await setup({ guests: guests(2), event: ev(10), replies: { "yes": P({ attendance: "coming", plus_ones: 1, people: [{ diet: "jain", allergy: "peanuts" }, { diet: "veg", allergy: null }] }) } }); await reply(w, E(1), "yes", 2); await at(w, 45);
    const r = await approveHeadcount(w.sql, await dash(w), await tokenOf(w), { ackEscalations: false, catererEmail: "cat@x.com", now: w.t0 }); assert.equal(r.status, "sent");
    const c = await mails(w, "and kind='caterer'"); assert.equal(c.length, 1); assert.ok(c[0].subject.startsWith("[EV-01] ")); assert.equal(c[0].body, "Headcount for Annual Client Dinner: 2"); assert.ok(!/Guest|jain|veg|peanut|G001/i.test(c[0].body)); } },
  { id: 29, severity: "high", input: "Host clicks approve twice (and a third time)", expected: "One caterer email only", assertion: "Send happens once", run: async () => {
    const w = await setup({ guests: guests(1), event: ev(10), replies: R }); await at(w, 45); const d = await dash(w), t = await tokenOf(w);
    for (let i = 0; i < 3; i++) await approveHeadcount(w.sql, d, t, { ackEscalations: false, catererEmail: "cat@x.com", now: w.t0 }); assert.equal((await mails(w, "and kind='caterer'")).length, 1); } },
  { id: 30, severity: "high", input: "VIP escalation open when the host opens the approve page", expected: "Open escalation listed (warning shown before the button); approve refused until the acknowledgement tick", assertion: "Friction: host sees the risk first", run: async () => {
    const w = await setup({ guests: guests(1, [1]), event: ev(10) }); await at(w, 45); const d = await dash(w), t = await tokenOf(w);
    assert.deepEqual((await approvalContext(w.sql, d, t))!.openEscalations.map((e) => e.guest_id), ["G001"]);
    assert.equal((await approveHeadcount(w.sql, d, t, { ackEscalations: false, catererEmail: "c@x.com", now: w.t0 })).status, "needs_ack"); assert.equal((await mails(w, "and kind='caterer'")).length, 0); } },
  { id: 31, severity: "high", input: "15 VIPs and capacity 50", expected: "30 seats reserved, 20 open", assertion: "Two seats per VIP in the sheet", run: async () => {
    const vips = Array.from({ length: 15 }, (_, i) => i + 1); const w = await setup({ guests: guests(36, vips), event: ev(50), replies: R });
    for (let i = 16; i <= 36; i++) await reply(w, E(i), "y0", i - 10); const st = await w.sql.query<any>("select seat_status, count(*)::int n from guests where not vip group by 1");
    const m = Object.fromEntries(st.map((s) => [s.seat_status, s.n])); assert.equal(m.ATTENDING, 20); assert.equal(m.WAITLISTED, 1); } },
  { id: 32, severity: "high", input: "VIPs bring no plus-one or decline", expected: "Unused reserved seats released to the waitlist in reply order", assertion: "Released seats reallocated", run: async () => {
    const w = await setup({ guests: guests(5, [1, 2]), event: ev(6), replies: R }); await reply(w, E(1), "no", 1); await reply(w, E(2), "y0", 2); await reply(w, E(3), "y0", 3); await reply(w, E(4), "y0", 4); await reply(w, E(5), "y0", 5);
    assert.deepEqual(await kinds(w, 5), ["invite", "waitlist"]); await at(w, 45); assert.deepEqual(lines(await finalOf(w)), ["G001 | DECLINED | 0", "G002 | ATTENDING | 1", "G003 | ATTENDING | 1", "G004 | ATTENDING | 1", "G005 | ATTENDING | 1"]); } },
  { id: 33, severity: "high", input: "VIP names two plus-ones", expected: "Flagged to the host as the host's call", assertion: "Extra plus-ones not decided by the system", run: async () => {
    const w = await setup({ guests: guests(1, [1]), event: ev(5), replies: R }); await reply(w, E(1), "y2", 2); await at(w, 45); const f = await finalOf(w); assert.equal(lines(f)[0], "G001 | ATTENDING | 2"); assert.ok(/your call/.test(f.body)); } },
  { id: 34, severity: "high", input: "Waitlisted guest promoted because a VIP was silent at close", expected: "Moved-up email sent; Final headcount shows ATTENDING", assertion: "Promotion is told", run: async () => {
    const w = await setup({ guests: guests(3, [1]), event: ev(3), replies: R }); await reply(w, E(2), "y0", 2); await reply(w, E(3), "y0", 3); await at(w, 45);
    assert.deepEqual(await kinds(w, 3), ["invite", "waitlist", "moved_up"]); assert.equal(lines(await finalOf(w))[2], "G003 | ATTENDING | 1"); } },
  { id: 35, severity: "high", input: "Guest replies clearly yes and a seat is free", expected: "Seat-confirmed email sent", assertion: "Confirmation is sent", run: async () => {
    const w = await setup({ guests: guests(1), event: ev(5), replies: R }); await reply(w, E(1), "y0", 2); assert.deepEqual(await kinds(w, 1), ["invite", "seat_confirmed"]); } },
  { id: 36, severity: "high", input: "Capacity smaller than two seats per VIP (15 VIPs, capacity 29)", expected: "File blocked, host told, zero guest mail", assertion: "capacity is smaller than two seats per VIP", run: async () => {
    const { r } = await badFile({ guests: guests(15, Array.from({ length: 15 }, (_, i) => i + 1)), event: ev(29) }); assert.ok(r.errors.join().includes("capacity is smaller than two seats per VIP")); } },
  { id: 37, severity: "low", input: "Window above 120 minutes (180)", expected: "Warning only; file accepted", assertion: "Owner expects results within two hours", run: async () => {
    const r = validateIntake(parseWorkbook(makeWorkbook({ event: ev(10, 15, 180) }))); assert.ok(r.ok); assert.ok(r.warnings.join().includes("two hours")); } },
];

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { at, finalOf, guestMails, mails, P, reply, setup } from "./engine-helpers";
import { processInbound, storeInbound } from "../src/lib/engine/replies";
import { handleUpload } from "../src/lib/engine/upload";
import { createTestDb } from "../src/lib/db";
import { makeWorkbook } from "./helpers";

const G = (n: number, vip = "No") => [`G${String(n).padStart(3, "0")}`, `Guest ${n}`, `g${n}@x.com`, vip];
const E = (g: string) => `g${g}@x.com`;
const guests = (n: number, vips: number[] = []) => Array.from({ length: n }, (_, i) => G(i + 1, vips.includes(i + 1) ? "Yes" : "No"));
const ev = (cap: number, gap = 15, win = 45) => [["EV-01", "Annual Client Dinner", cap, "host@example.com", gap, win]];
const lines = (m: any) => String(m.body).split("\n").filter((l: string) => /^G\d+ \|/.test(l));

describe("upload and bad files (evals 1 to 5)", () => {
  it("eval 1: template file => one invite to G001, subject starts [EV-01]", async () => {
    const sql = await createTestDb();
    const fs = await import("node:fs");
    const r = await handleUpload(sql, fs.readFileSync("samples/BasilBrass_Input_Template.xlsx"), { now: new Date(), emailMode: "dry_run" });
    expect(r.ok).toBe(true);
    const m = await sql.query<any>("select * from outbox");
    expect(m).toHaveLength(1);
    expect(m[0].to_address).toBe("neha.joshi@example.com");
    expect(m[0].subject.startsWith("[EV-01] ")).toBe(true);
    expect(m[0].body).toMatch(/Veg, Non-veg or Jain/);
    expect(m[0].body).toMatch(/allergy/i);
    expect(m[0].body).toMatch(/bringing anyone/);
    expect(m[0].body).toMatch(/Are you coming/);
  });

  it.each([
    ["eval 2: missing Guests sheet", { guests: null }],
    ["eval 3: empty guest list", { guests: [] }],
    ["eval 4: one guest with no email", { guests: [G(1), ["G002", "B", "", "No"]] }],
  ])("%s => host told, ZERO guest emails", async (_n, opt) => {
    const sql = await createTestDb();
    const r = await handleUpload(sql, makeWorkbook(opt as any), { now: new Date(), emailMode: "dry_run" });
    expect(r.ok).toBe(false);
    expect(r.hostNotified).toBe(true);
    const m = await sql.query<any>("select * from outbox");
    expect(m.filter((x) => x.guest_pk)).toHaveLength(0);
    expect(m).toHaveLength(1);
    expect(m[0].to_address).toBe("host@example.com");
    expect(m[0].subject.startsWith("[EV-01]")).toBe(true);
    expect((await sql.query("select 1 from events"))).toHaveLength(0);
  });

  it("eval 5: host_email empty => loud error, ZERO emails of any kind", async () => {
    const sql = await createTestDb();
    const r = await handleUpload(sql, makeWorkbook({ event: [["EV-01", "D", 60, "", 15, 45]] }), { now: new Date(), emailMode: "dry_run" });
    expect(r.ok).toBe(false);
    expect(r.errors.join()).toContain("host_email is empty");
    expect(await sql.query("select 1 from outbox")).toHaveLength(0);
    expect((await sql.query("select 1 from audit_log where level = 'error'")).length).toBeGreaterThan(0);
  });

  it("C4: uploading the same file twice makes two independent events; the second changes nothing in the first (only when duplicates are allowed; by default the ID is unique, see tests/duplicate-event.test.ts)", async () => {
    process.env.ALLOW_DUPLICATE_EVENT_ID = "true"; try {
    const w = await setup({ guests: guests(2), event: ev(10) });
    const before = (await mails(w)).length;
    const r = await handleUpload(w.sql, makeWorkbook({ guests: guests(2), event: ev(10) }), { now: w.t0, emailMode: "dry_run" });
    expect(r.ok).toBe(true);
    expect(r.eventPk).not.toBe(w.eventPk);
    expect((await mails(w)).length).toBe(before + 2); // only the new event's 2 invites were added
    expect((await w.sql.query<any>("select status from events where id = $1", [w.eventPk]))[0].status).toBe("running");
    expect((await w.sql.query<any>("select count(*)::int n from outbox where event_pk = $1", [w.eventPk]))[0].n).toBe(2);
    } finally { delete process.env.ALLOW_DUPLICATE_EVENT_ID; }
  });
});

describe("replies, suppression, clarify, reminders", () => {
  it("evals 6 and 7: decline and opt-out => DECLINED 0 and never emailed again (through reminders and close)", async () => {
    const w = await setup({ guests: guests(3), event: ev(10), replies: { "can't make it": P({ attendance: "declined" }), "please stop emailing me": P({ attendance: "opted_out" }) } });
    const sentAfterInvite = (await guestMails(w)).length; // 3 invites
    await reply(w, E("1"), "can't make it", 2);
    await reply(w, E("2"), "please stop emailing me", 3);
    await at(w, 15); await at(w, 30); await at(w, 45); await at(w, 50);
    const gm = await guestMails(w);
    const g1 = gm.filter((m) => m.to_address === E("1")), g2 = gm.filter((m) => m.to_address === E("2")), g3 = gm.filter((m) => m.to_address === E("3"));
    expect(g1.map((m) => m.kind)).toEqual(["invite"]);
    expect(g2.map((m) => m.kind)).toEqual(["invite"]);
    expect(g3.map((m) => m.kind)).toEqual(["invite", "reminder", "reminder"]);
    expect(sentAfterInvite).toBe(3);
    expect(lines(await finalOf(w))).toEqual(["G001 | DECLINED | 0", "G002 | DECLINED | 0", "G003 | NO_REPLY | 0"]);
    expect((await w.sql.query("select 1 from do_not_contact")).length).toBe(2);
  });

  it("eval 8: 'will bring my wife' => ATTENDING 2, seat-confirmed email (eval 35)", async () => {
    const w = await setup({ guests: guests(2), event: ev(10), replies: { "will bring my wife": P({ attendance: "coming", plus_ones: 1, people: [{ diet: "not_stated", allergy: null }, { diet: "not_stated", allergy: null }] }) } });
    await reply(w, E("1"), "will bring my wife", 2);
    await at(w, 45);
    expect(lines(await finalOf(w))[0]).toBe("G001 | ATTENDING | 2");
    const gm = (await guestMails(w)).filter((m) => m.to_address === E("1"));
    expect(gm.map((m) => m.kind)).toEqual(["invite", "seat_confirmed"]);
    expect(gm[1].subject.startsWith("[EV-01]")).toBe(true);
  });

  it("eval 9 and O7: maybe => ONE clarify; still unclear => NO_REPLY, no second clarify, no reminders", async () => {
    const w = await setup({ guests: guests(1), event: ev(10), replies: { "maybe, let me check": P({ attendance: "unclear" }), "hmm not sure": P({ attendance: "unclear" }) } });
    await reply(w, E("1"), "maybe, let me check", 3);
    await reply(w, E("1"), "hmm not sure", 6);
    await at(w, 15); await at(w, 30); await at(w, 45);
    const kinds = (await guestMails(w)).map((m) => m.kind);
    expect(kinds).toEqual(["invite", "clarify"]);
    expect(lines(await finalOf(w))).toEqual(["G001 | NO_REPLY | 0"]);
    expect((await w.sql.query<any>("select clarify_sent, reminders_sent from guests"))[0]).toMatchObject({ clarify_sent: 1, reminders_sent: 0 });
  });

  it("maybe then a clear yes after clarification => attending; reply order uses the clear reply time (O6)", async () => {
    const w = await setup({ guests: guests(1), event: ev(10), replies: { "maybe": P({ attendance: "unclear" }), "yes coming": P({ attendance: "coming", plus_ones: 0, people: [{ diet: "veg", allergy: null }] }) } });
    await reply(w, E("1"), "maybe", 3);
    await reply(w, E("1"), "yes coming", 9);
    const [g] = await w.sql.query<any>("select reply_status, reply_time from guests");
    expect(g.reply_status).toBe("coming");
    expect(new Date(g.reply_time).toISOString()).toBe("2026-12-01T10:09:00.000Z");
  });

  it("evals 10 and 27: no reply => reminders only after the gap, max 2, none after close; follows gap 20 / window 60", async () => {
    const w = await setup({ guests: guests(1), event: ev(10, 20, 60) });
    await at(w, 19);
    expect((await guestMails(w)).map((m) => m.kind)).toEqual(["invite"]);
    await at(w, 20);
    expect((await guestMails(w)).map((m) => m.kind)).toEqual(["invite", "reminder"]);
    await at(w, 40);
    expect((await guestMails(w)).map((m) => m.kind)).toEqual(["invite", "reminder", "reminder"]);
    await at(w, 59);
    expect((await w.sql.query<any>("select status from events"))[0].status).toBe("running");
    await at(w, 60);
    await at(w, 200);
    expect((await guestMails(w)).map((m) => m.kind)).toEqual(["invite", "reminder", "reminder"]);
    expect((await w.sql.query<any>("select status from events"))[0].status).toBe("closed");
  });

  it("idempotency: ticking the same minute many times sends nothing twice", async () => {
    const w = await setup({ guests: guests(2, [1]), event: ev(10) });
    for (const m of [15, 15, 15, 30, 30, 45, 45, 45, 46]) await at(w, m);
    const all = await mails(w);
    const keys = all.map((m) => m.idempotency_key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(all.filter((m) => m.kind === "final_headcount")).toHaveLength(1);
    expect(all.filter((m) => m.kind === "escalation")).toHaveLength(1);
  });
});

describe("seating end to end (evals 12 to 23, 31 to 35)", () => {
  const yes = (plus = 0) => P({ attendance: "coming", plus_ones: plus, people: Array.from({ length: plus + 1 }, () => ({ diet: "not_stated" as const, allergy: null })) });
  const replies = { y0: yes(0), y1: yes(1), y2: yes(2), no: P({ attendance: "declined" }) };

  it("eval 12: one over capacity => last non-VIP waitlisted and told", async () => {
    const w = await setup({ guests: guests(3), event: ev(3), replies });
    await reply(w, E("1"), "y1", 1); await reply(w, E("2"), "y0", 2); await reply(w, E("3"), "y0", 3);
    const wl = (await guestMails(w)).filter((m) => m.to_address === E("3"));
    expect(wl.map((m) => m.kind)).toEqual(["invite", "waitlist"]);
    expect(wl[1].body).toMatch(/waitlist/i);
    await at(w, 45);
    expect(lines(await finalOf(w))).toEqual(["G001 | ATTENDING | 2", "G002 | ATTENDING | 1", "G003 | WAITLISTED | 0"]);
  });

  it("evals 13 and 19: VIP replies last, venue full => reserved seats honoured, last non-VIP waitlisted", async () => {
    const w = await setup({ guests: guests(4, [4]), event: ev(4), replies });
    await reply(w, E("1"), "y0", 1); await reply(w, E("2"), "y0", 2); await reply(w, E("3"), "y0", 3); await reply(w, E("4"), "y1", 40);
    await at(w, 45);
    expect(lines(await finalOf(w))).toEqual(["G001 | ATTENDING | 1", "G002 | ATTENDING | 1", "G003 | WAITLISTED | 0", "G004 | ATTENDING | 2"]);
  });

  it("eval 18: only 1 seat left, guest with a plus-one => seated, plus-one waitlisted, plain-words email, line ATTENDING | 1", async () => {
    const w = await setup({ guests: guests(2), event: ev(2), replies });
    await reply(w, E("1"), "y0", 1); await reply(w, E("2"), "y1", 2);
    const m = (await guestMails(w)).filter((x) => x.to_address === E("2")).pop()!;
    expect(m.kind).toBe("waitlist_partial");
    expect(m.body).toContain("Your seat is confirmed. Your plus-one is on the waitlist.");
    await at(w, 45);
    expect(lines(await finalOf(w))).toContain("G002 | ATTENDING | 1");
  });

  it("evals 14, 22, 34: silent VIP => not counted, ESCALATION [G001] at close, seats released, waitlisted guest promoted and told", async () => {
    const w = await setup({ guests: guests(3, [1]), event: ev(3), replies });
    await reply(w, E("2"), "y0", 2); await reply(w, E("3"), "y0", 3); // 1 reserved pair for G001 leaves 1 open
    expect((await guestMails(w)).filter((m) => m.to_address === E("3")).map((m) => m.kind)).toEqual(["invite", "waitlist"]);
    await at(w, 44);
    expect(await mails(w, "and kind='escalation'")).toHaveLength(0); // not before close (O3)
    await at(w, 45);
    const esc = await mails(w, "and kind='escalation'");
    expect(esc).toHaveLength(1);
    expect(esc[0].subject).toBe("[EV-01] ESCALATION [G001]");
    expect(esc[0].to_address).toBe("host@example.com");
    const fin = await finalOf(w);
    expect(fin.subject).toBe("[EV-01] Final headcount");
    expect(lines(fin)).toEqual(["G001 | NO_REPLY | 0", "G002 | ATTENDING | 1", "G003 | ATTENDING | 1"]);
    expect(fin.body).toContain("Total headcount (including plus-ones): 2");
    expect((await guestMails(w)).filter((m) => m.to_address === E("3")).map((m) => m.kind)).toEqual(["invite", "waitlist", "moved_up"]);
    expect(String((await guestMails(w)).filter((m) => m.kind === "moved_up")[0].body)).toContain("moved from the waitlist to attending");
  });

  it("eval 20: a VIP declines before close => seats released at close in reply order; promoted guests told", async () => {
    const w = await setup({ guests: guests(3, [1]), event: ev(3), replies });
    await reply(w, E("1"), "no", 1); await reply(w, E("2"), "y0", 2); await reply(w, E("3"), "y1", 3); // G003 wants 2, no seat open => waitlisted whole group
    await at(w, 45);
    expect(lines(await finalOf(w))).toEqual(["G001 | DECLINED | 0", "G002 | ATTENDING | 1", "G003 | ATTENDING | 2"]);
    const moved = (await guestMails(w)).filter((m) => m.kind === "moved_up");
    expect(moved).toHaveLength(1);
    expect(moved[0].body).toContain("moved from the waitlist to attending"); // G003 had no seat before (1 open seat went to G002)
    expect((await mails(w, "and kind='escalation'"))).toHaveLength(0); // a decliner is not escalated
  });

  it("eval 21: VIP replies late but before close => seated and counted", async () => {
    const w = await setup({ guests: guests(2, [1]), event: ev(4), replies });
    await reply(w, E("1"), "y1", 44);
    await at(w, 45);
    expect(lines(await finalOf(w))[0]).toBe("G001 | ATTENDING | 2");
    expect(await mails(w, "and kind='escalation'")).toHaveLength(0);
  });

  it("eval 23: nobody replies => every line NO_REPLY 0, total 0, one ESCALATION per VIP, Final headcount still sent", async () => {
    const w = await setup({ guests: guests(4, [1, 3]), event: ev(10) });
    await at(w, 45);
    const fin = await finalOf(w);
    expect(lines(fin).every((l) => l.endsWith("| NO_REPLY | 0"))).toBe(true);
    expect(fin.body).toContain("Total headcount (including plus-ones): 0");
    expect((await mails(w, "and kind='escalation'")).map((m) => m.subject).sort()).toEqual(["[EV-01] ESCALATION [G001]", "[EV-01] ESCALATION [G003]"]);
  });

  it("eval 33 / D4: VIP names two plus-ones => 2 seats, flagged to the host as their call", async () => {
    const w = await setup({ guests: guests(1, [1]), event: ev(5), replies });
    await reply(w, E("1"), "y2", 3);
    await at(w, 45);
    const fin = await finalOf(w);
    expect(lines(fin)).toEqual(["G001 | ATTENDING | 2"]);
    expect(fin.body).toMatch(/your call/);
    expect((await guestMails(w)).find((m) => m.kind === "seat_confirmed")!.body).toMatch(/host will get in touch/);
  });

  it("eval 31: 15 VIPs and capacity 50 => 30 reserved, 20 open (non-VIPs 21st is waitlisted)", async () => {
    const vips = Array.from({ length: 15 }, (_, i) => i + 1);
    const w = await setup({ guests: guests(36, vips), event: ev(50), replies });
    for (let i = 16; i <= 36; i++) await reply(w, E(String(i)), "y0", i - 10);
    const st = await w.sql.query<any>("select seat_status, count(*)::int n from guests where not vip group by 1");
    expect(Object.fromEntries(st.map((s) => [s.seat_status, s.n]))).toMatchObject({ ATTENDING: 20, WAITLISTED: 1 });
  });
});

describe("diets and the tally (evals 15, 25, 26)", () => {
  it("per-person capture: both Jain, one allergic to peanuts; plus-one with no diet => Not stated", async () => {
    const w = await setup({
      guests: guests(2), event: ev(10),
      replies: {
        "me and my wife, both Jain, she is allergic to peanuts": P({ attendance: "coming", plus_ones: 1, people: [{ diet: "jain", allergy: null }, { diet: "jain", allergy: "peanuts" }] }),
        "yes with my friend": P({ attendance: "coming", plus_ones: 1, people: [{ diet: "veg", allergy: null }] }),
      },
    });
    await reply(w, E("1"), "me and my wife, both Jain, she is allergic to peanuts", 2);
    await reply(w, E("2"), "yes with my friend", 3);
    await at(w, 45);
    const fin = await finalOf(w);
    expect(lines(fin)).toEqual(["G001 | ATTENDING | 2", "G002 | ATTENDING | 2"]);
    expect(fin.body).toContain("Total headcount (including plus-ones): 4");
    expect(fin.body).toContain("Jain: 2");
    expect(fin.body).toContain("Veg: 1");
    expect(fin.body).toContain("Not stated: 1");
    expect(fin.body).toContain("Allergy (peanuts): 1");
  });
});

describe("messy mail, late replies, changed minds, reader failure (O6, O9, O12, O14)", () => {
  const yes = P({ attendance: "coming", plus_ones: 0, people: [{ diet: "veg", allergy: null }] });
  it("bounce, out-of-office, unknown sender, multi-guest: never counted, logged, in the review list; no emails back", async () => {
    const w = await setup({ guests: guests(2), event: ev(10), replies: { "we both will come": P({ attendance: "coming", plus_ones: 1, speaks_for_others: true }) } });
    await reply(w, "mailer-daemon@googlemail.com", "Delivery to g2@x.com failed", 2, "Delivery Status Notification (Failure) [EV-01]");
    await reply(w, E("1"), "I am out of office until Monday", 3, "Automatic reply: [EV-01] You are invited");
    await reply(w, "stranger@else.com", "yes!", 4);
    await reply(w, E("2"), "we both will come", 5);
    const q = await w.sql.query<any>("select reason from host_review_queue order by created_at");
    expect(q.map((x) => x.reason).sort()).toEqual(["auto-reply (not counted)", "bounced email", "reply may cover several guests", "unknown sender"]);
    expect((await w.sql.query<any>("select count(*)::int n from guests where reply_status <> 'no_reply'"))[0].n).toBe(0);
    expect(w.reader.calls).toEqual(["we both will come"]); // bounce, auto and unknown never reached the AI
    expect((await guestMails(w)).every((m) => m.kind === "invite")).toBe(true);
  });

  it("O14: a reply after the window closed is not counted but logged", async () => {
    const w = await setup({ guests: guests(1), event: ev(10), replies: { "yes": yes } });
    await at(w, 45);
    await reply(w, E("1"), "yes", 50);
    expect((await w.sql.query<any>("select reply_status from guests"))[0].reply_status).toBe("no_reply");
    expect((await w.sql.query<any>("select kind from inbound_replies"))[0].kind).toBe("late");
    expect(w.reader.calls).toHaveLength(0);
  });

  it("O9: a reply from a decliner is never answered, not read by the AI, and shown for review", async () => {
    const w = await setup({ guests: guests(1), event: ev(10), replies: { "no": P({ attendance: "declined" }) } });
    await reply(w, E("1"), "no", 2);
    await reply(w, E("1"), "actually i can come", 4);
    expect((await guestMails(w)).map((m) => m.kind)).toEqual(["invite"]);
    expect(w.reader.calls).toEqual(["no"]);
    expect((await w.sql.query<any>("select reason from host_review_queue"))[0].reason).toBe("reply after decline/opt-out");
  });

  it("O6: a changed answer is NOT auto-resolved: earlier state kept, host review item created", async () => {
    const w = await setup({ guests: guests(1), event: ev(10), replies: { "yes": yes, "sorry no": P({ attendance: "declined" }) } });
    await reply(w, E("1"), "yes", 2);
    await reply(w, E("1"), "sorry no", 4);
    expect((await w.sql.query<any>("select reply_status from guests"))[0].reply_status).toBe("coming");
    expect((await w.sql.query<any>("select reason from host_review_queue"))[0].reason).toBe("changed answer: now declined");
  });

  it("reader unavailable (kill switch / failure): reply goes to host review, host is told once, nothing decided", async () => {
    const w = await setup({ guests: guests(2), event: ev(10), replies: { "yes1": "fail", "yes2": "fail" } });
    await reply(w, E("1"), "yes1", 2); await reply(w, E("2"), "yes2", 3);
    expect((await w.sql.query<any>("select count(*)::int n from guests where reply_status <> 'no_reply'"))[0].n).toBe(0);
    expect(await mails(w, "and kind='host_notice'")).toHaveLength(1);
    expect((await w.sql.query<any>("select count(*)::int n from host_review_queue where reason = 'reader unavailable'"))[0].n).toBe(2);
  });

  it("opt-out AFTER confirming: no more emails at once, seat kept, host decides (O6)", async () => {
    const w = await setup({ guests: guests(1), event: ev(10), replies: { "yes": yes, "stop emailing me": P({ attendance: "opted_out" }) } });
    await reply(w, E("1"), "yes", 2);
    await reply(w, E("1"), "stop emailing me", 4);
    await at(w, 45);
    expect((await w.sql.query<any>("select count(*)::int n from do_not_contact"))[0].n).toBe(1);
    expect(lines(await finalOf(w))).toEqual(["G001 | ATTENDING | 1"]);
  });

  it("suppression is enforced at SEND time too: a queued mail to a guest who then declines is suppressed", async () => {
    const w = await setup({ guests: guests(1), event: ev(10) });
    const [g] = await w.sql.query<any>("select id from guests");
    await w.sql.query("insert into outbox (event_pk, guest_pk, kind, to_address, subject, body, dry_run, idempotency_key) values ($1,$2,'reminder','g1@x.com','[EV-01] x','x',true,'manual-1')", [w.eventPk, g.id]);
    await w.sql.query("insert into do_not_contact (event_pk, guest_pk, reason) values ($1,$2,'declined')", [w.eventPk, g.id]);
    await at(w, 1);
    expect((await w.sql.query<any>("select status from outbox where idempotency_key = 'manual-1'"))[0].status).toBe("suppressed");
  });
});


describe("case ceiling: 120 guests (found by the external test run: the upload timed out)", () => {
  it("120 guests: 120 invites, 240 reminders at the right times, close works, all via set-based queries", async () => {
    const many = Array.from({ length: 120 }, (_, i) => [`G${i + 1}`, `Guest ${i}`, `g${i + 1}@x.com`, i < 10 ? "Yes" : "No"]);
    const w = await setup({ guests: many, event: ev(100) });
    expect((await mails(w, "and kind='invite'")).length).toBe(120);
    await at(w, 15); await at(w, 30);
    expect((await mails(w, "and kind='reminder'")).length).toBe(240);
    await at(w, 45);
    expect((await mails(w, "and kind='escalation'")).length).toBe(10); // 10 silent VIPs
    expect(lines(await finalOf(w)).length).toBe(120);
    const keys = (await mails(w)).map((m) => m.idempotency_key);
    expect(new Set(keys).size).toBe(keys.length);
  }, 60000);
});

describe("C4: the same file uploaded several times never mixes events (found by the external run: replies were ambiguous)", () => {
  beforeAll(() => { process.env.ALLOW_DUPLICATE_EVENT_ID = "true"; }); afterAll(() => { delete process.env.ALLOW_DUPLICATE_EVENT_ID; });
  async function twice() {
    const w = await setup({ guests: guests(2), event: ev(10), replies: { "yes alone": P({ attendance: "coming", plus_ones: 0, people: [{ diet: "veg", allergy: null }] }) } });
    const r2 = await handleUpload(w.sql, makeWorkbook({ guests: guests(2), event: ev(10) }), { now: w.t0, emailMode: "dry_run" });
    const evs = await w.sql.query<any>("select * from events order by created_at");
    return { w, e1: evs[0], e2: evs[1], r2 };
  }
  it("the Simulate form applies a reply to exactly the selected guest of exactly that event", async () => {
    const { w, e1, e2 } = await twice();
    const { simulateReply } = await import("../src/lib/engine/host");
    const g2 = (await w.sql.query<any>("select id from guests where event_pk = $1 and guest_id = 'G001'", [e2.id]))[0].id;
    await simulateReply(w.sql, w.reader, e2, g2, "yes alone", w.t0);
    const st = await w.sql.query<any>("select event_pk, reply_status from guests where guest_id = 'G001'");
    expect(st.find((x) => x.event_pk === e2.id).reply_status).toBe("coming");
    expect(st.find((x) => x.event_pk === e1.id).reply_status).toBe("no_reply"); // the other upload is untouched
    expect((await w.sql.query<any>("select count(*)::int n from host_review_queue"))[0].n).toBe(0);
  });
  it("an email reply carrying the event reference routes to the right event; one without it is NOT guessed (host review)", async () => {
    const { w, e1, e2 } = await twice();
    const inv = (await w.sql.query<any>("select subject from outbox where event_pk = $1 and kind = 'invite' limit 1", [e2.id]))[0].subject;
    expect(inv).toMatch(/^\[EV-01\] .* \(ref [a-z0-9]{5}\)$/); // still starts with the event tag (case rule 12)
    const id1 = await storeInbound(w.sql, { from: E("1"), subject: "Re: " + inv, body: "yes alone", receivedAt: new Date(w.t0.getTime() + 60_000) });
    await processInbound({ sql: w.sql, reader: w.reader }, id1!);
    const st = await w.sql.query<any>("select event_pk, reply_status from guests where guest_id = 'G001'");
    expect(st.find((x) => x.event_pk === e2.id).reply_status).toBe("coming");
    expect(st.find((x) => x.event_pk === e1.id).reply_status).toBe("no_reply");
    const id2 = await storeInbound(w.sql, { from: E("1"), subject: "Re: [EV-01] You are invited", body: "yes alone", receivedAt: new Date(w.t0.getTime() + 90_000) });
    expect(await processInbound({ sql: w.sql, reader: w.reader }, id2!)).toBe("ambiguous");
    const rq = await w.sql.query<any>("select event_pk, reason from host_review_queue");
    expect(rq.map((x) => x.reason)).toEqual(["ambiguous reply", "ambiguous reply"]);
    expect(new Set(rq.map((x) => x.event_pk))).toEqual(new Set([e1.id, e2.id])); // both candidate events get it
  });
});

import { describe, expect, it } from "vitest";
import { allocateSeats } from "../src/lib/logic/seating";
import { at, P, reply, setup } from "./engine-helpers";
import { decideVipExtra } from "../src/lib/engine/host";

const G = (n: number, vip = "No") => [`G${String(n).padStart(3, "0")}`, `Guest ${n}`, `g${n}@x.com`, vip];
const ev = (cap: number, gap = 15, win = 45) => [["EV-01", "Annual Client Dinner", cap, "host@example.com", gap, win]];
const base = (o: any) => ({ replyStatus: "coming", plusOnes: 0, people: [], replyTime: new Date(1), order: 0, ...o });

describe("seating: host-allowed extra seats for a VIP", () => {
  it("default stays VIP + 1; allowed extras add seats and come out of the open seats", () => {
    const g = [base({ guestId: "V", vip: true, plusOnes: 3, order: 0 }), base({ guestId: "A", vip: false, plusOnes: 0, order: 1, replyTime: new Date(2) })];
    const none = allocateSeats(g as any, 6, false).results; expect(none[0]!.seatsGiven).toBe(2); expect(none[0]!.vipExtraPlusOnes).toBe(2);
    const some = allocateSeats(g.map((x) => (x.guestId === "V" ? { ...x, extraAllowed: 2 } : x)) as any, 6, false).results;
    expect(some[0]).toMatchObject({ seatsGiven: 4, vipExtraPlusOnes: 0 }); expect(some[1]!.seatsGiven).toBe(1);
  });
});

describe("a VIP who asks for extra guests", () => {
  it("emails the host once, shows the choice, and Allow adds the seats; Keep does not", async () => {
    const w = await setup({ guests: [G(1, "Yes"), G(2)], event: ev(8), replies: { "bringing three": P({ attendance: "coming", plus_ones: 3 }) } });
    await reply(w, "g1@x.com", "bringing three", 1);
    await reply(w, "g1@x.com", "bringing three", 2); // a second reply must not email the host again
    const mails = await w.sql.query<any>("select * from outbox where kind = 'host_decision'");
    expect(mails).toHaveLength(1); expect(mails[0].to_address).toBe("host@example.com"); expect(mails[0].subject).toMatch(/\[EV-01\].*HOST DECISION \[G001\] 2 extra guests/); expect(mails[0].body).toMatch(/Allow 2 extra/);
    const [e] = await w.sql.query<any>("select * from events"); const [g] = await w.sql.query<any>("select id from guests where guest_id = 'G001'");
    const keep = await decideVipExtra(w.sql, e, g.id, "keep"); expect(keep.ok).toBe(true);
    expect((await w.sql.query<any>("select seats_given, host_extra_decided from guests where guest_id='G001'"))[0]).toMatchObject({ seats_given: 2, host_extra_decided: true });
    const allow = await decideVipExtra(w.sql, e, g.id, "allow"); expect(allow.ok).toBe(true);
    expect((await w.sql.query<any>("select seats_given, vip_extra_plus_ones from guests where guest_id='G001'"))[0]).toMatchObject({ seats_given: 4, vip_extra_plus_ones: 0 });
  });
  it("Allow is refused when the venue has no room", async () => {
    const w = await setup({ guests: [G(1, "Yes"), G(2, "Yes")], event: ev(4), replies: { "bringing three": P({ attendance: "coming", plus_ones: 3 }) } });
    await reply(w, "g1@x.com", "bringing three", 1);
    const [e] = await w.sql.query<any>("select * from events"); const [g] = await w.sql.query<any>("select id from guests where guest_id = 'G001'");
    const r = await decideVipExtra(w.sql, e, g.id, "allow"); expect(r.ok).toBe(false);
  });
});

describe("reminders: never two at once, always a full gap apart", () => {
  it("a late tick sends reminder 1 only; reminder 2 waits a full gap after it", async () => {
    const w = await setup({ guests: [G(1)], event: ev(10, 5, 30) });
    const count = async () => (await w.sql.query<any>("select count(*)::int n from outbox where kind='reminder'"))[0].n;
    await at(w, 12); expect(await count()).toBe(1); // reminder 1 (due 5) and 2 (due 10) were both overdue: only one goes
    await at(w, 13); expect(await count()).toBe(1);
    await at(w, 16); expect(await count()).toBe(1);
    await at(w, 17.1); expect(await count()).toBe(2); // 12 + gap 5
  });
  it("on time with gap 5 / window 15: reminders at 5 and 10, then the window closes at 15", async () => {
    const w = await setup({ guests: [G(1)], event: ev(10, 5, 15) });
    const kinds = async () => (await w.sql.query<any>("select sequence from outbox where kind='reminder' order by sequence")).map((x: any) => x.sequence);
    await at(w, 4); expect(await kinds()).toEqual([]); await at(w, 5); expect(await kinds()).toEqual([1]); await at(w, 10); expect(await kinds()).toEqual([1, 2]); await at(w, 15);
    expect((await w.sql.query<any>("select status from events"))[0].status).toBe("closed");
  });
});

describe("an allergy never vanishes silently", () => {
  const reply1 = "yes i will come, i will bring 2 people two are veg and me non veg, one person is lactose intolerant";
  it("reader returns no allergy but the reply mentions one => host review item, and the Final headcount email names it", async () => {
    const w = await setup({ guests: [G(1, "Yes")], event: ev(8), replies: { [reply1]: P({ attendance: "coming", plus_ones: 2, people: [{ diet: "non_veg", allergy: null }, { diet: "veg", allergy: null }, { diet: "veg", allergy: null }] }) } });
    await reply(w, "g1@x.com", reply1, 1);
    const q = await w.sql.query<any>("select reason, detail from host_review_queue");
    expect(q.map((x: any) => x.reason)).toEqual(["allergy mentioned, not matched"]); expect(q[0].detail).toMatch(/lactose intolerant/);
    await at(w, 50);
    const f = (await w.sql.query<any>("select body from outbox where kind='final_headcount'"))[0];
    expect(f.body).toMatch(/allergy mentioned, not matched \(G001\)/);
  });
  it("an allergy on a person without a seat is named in the Final headcount notes", async () => {
    const w = await setup({ guests: [G(1, "Yes")], event: ev(8), replies: { x: P({ attendance: "coming", plus_ones: 2, people: [{ diet: "non_veg", allergy: null }, { diet: "veg", allergy: null }, { diet: "veg", allergy: "lactose intolerance" }] }) } });
    await reply(w, "g1@x.com", "x", 1); await at(w, 50);
    const f = (await w.sql.query<any>("select body from outbox where kind='final_headcount'"))[0];
    expect(f.body).toMatch(/G001: an allergy or requirement \(lactose intolerance\) was given for a person who has no seat/);
  });
});

describe("dashboard Approve button (works in live mode)", () => {
  it("issues a fresh single-use token only for a closed event; approval then sends ONE caterer email; the token cannot be reused", async () => {
    const { issueApprovalToken, approveHeadcount } = await import("../src/lib/engine/approve");
    const w = await setup({ guests: [G(1)], event: ev(8) });
    const [e0] = await w.sql.query<any>("select dashboard_token from events");
    expect(await issueApprovalToken(w.sql, e0.dashboard_token)).toBeNull(); // window still open
    await at(w, 50);
    const t = await issueApprovalToken(w.sql, e0.dashboard_token); expect(t).toBeTruthy();
    const r1 = await approveHeadcount(w.sql, e0.dashboard_token, t!, { ackEscalations: true, catererEmail: "caterer@example.com", now: new Date() }); expect(r1.status).toBe("sent");
    expect((await w.sql.query<any>("select 1 from outbox where kind='caterer'")).length).toBe(1);
    expect(await issueApprovalToken(w.sql, e0.dashboard_token)).toBeNull(); // already approved
    const r2 = await approveHeadcount(w.sql, e0.dashboard_token, t!, { ackEscalations: true, catererEmail: "caterer@example.com", now: new Date() }); expect(["already", "invalid_token"]).toContain(r2.status);
    expect((await w.sql.query<any>("select 1 from outbox where kind='caterer'")).length).toBe(1);
  });
});

describe("manual close (event cancelled or plans changed)", () => {
  it("reads replies already received, closes like the normal close, sends ONE Final headcount, stops timers, and cannot run twice", async () => {
    const { closeWindowNow } = await import("../src/lib/engine/host");
    const w = await setup({ guests: [G(1, "Yes"), G(2), G(3)], event: ev(10), replies: { yes: P({ attendance: "coming", plus_ones: 0 }) } });
    // a reply is sitting unprocessed in the inbox when the host closes
    const { storeInbound } = await import("../src/lib/engine/replies");
    await storeInbound(w.sql, { from: "g2@x.com", subject: "Re: [EV-01] You are invited", body: "yes", receivedAt: new Date(w.t0.getTime() + 1000) });
    const r = await closeWindowNow({ sql: w.sql, reader: w.reader, now: w.t0 }, w.eventPk);
    expect(r.ok).toBe(true);
    expect((await w.sql.query<any>("select status from events"))[0].status).toBe("closed");
    expect((await w.sql.query<any>("select seat_status from guests where guest_id='G002'"))[0].seat_status).toBe("ATTENDING"); // the waiting reply was counted
    const finals = await w.sql.query<any>("select body from outbox where kind='final_headcount'"); expect(finals).toHaveLength(1); expect(finals[0].body).toMatch(/G002 \| ATTENDING \| 1/);
    expect((await w.sql.query<any>("select 1 from outbox where kind='escalation'")).length).toBe(1); // silent VIP G001 is escalated, not counted
    expect((await w.sql.query<any>("select 1 from scheduled_actions where not done")).length).toBe(0);
    expect((await w.sql.query<any>("select 1 from audit_log where type='manual_close'")).length).toBe(1);
    expect((await w.sql.query<any>("select 1 from outbox where kind='caterer'")).length).toBe(0); // still needs the host's approval
    expect((await closeWindowNow({ sql: w.sql, reader: w.reader, now: w.t0 }, w.eventPk)).ok).toBe(false);
    expect((await w.sql.query<any>("select 1 from outbox where kind='final_headcount'")).length).toBe(1);
  });
});

describe("exploratory finding: an implausible number of plus-ones is not applied", () => {
  it("1000 plus-ones goes to host review, gives no seat, stops reminders, and a normal reply still works", async () => {
    const w = await setup({ guests: [G(1), G(2)], event: ev(20), replies: { "coming with 1000 plus ones": P({ attendance: "coming", plus_ones: 1000 }), "coming with 2": P({ attendance: "coming", plus_ones: 2 }) } });
    await reply(w, "g1@x.com", "coming with 1000 plus ones", 1);
    const [g1] = await w.sql.query<any>("select reply_status, seats_given from guests where guest_id='G001'"); expect(g1).toMatchObject({ reply_status: "no_reply", seats_given: 0 });
    expect((await w.sql.query<any>("select reason from host_review_queue")).map((x: any) => x.reason)).toEqual(["implausible number of plus-ones"]);
    expect((await w.sql.query<any>("select 1 from scheduled_actions where guest_pk = (select id from guests where guest_id='G001') and type='reminder' and not done")).length).toBe(0);
    await reply(w, "g2@x.com", "coming with 2", 2);
    expect((await w.sql.query<any>("select seats_given from guests where guest_id='G002'"))[0].seats_given).toBe(3);
  });
});

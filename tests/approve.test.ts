import { describe, expect, it } from "vitest";
import { at, finalOf, mails, P, reply, setup } from "./engine-helpers";
import { approvalContext, approveHeadcount, setHold } from "../src/lib/engine/approve";
import { resolveEscalation } from "../src/lib/engine/host";

const G = (n: number, vip = "No") => [`G${n}`, `Guest ${n}`, `g${n}@x.com`, vip];
const yes = P({ attendance: "coming", plus_ones: 1, people: [{ diet: "veg", allergy: "peanuts" }, { diet: "jain", allergy: null }] });
const tokenOf = async (w: any) => /\?t=([A-Za-z0-9_-]+)/.exec((await finalOf(w)).body)![1]!;
const dash = async (w: any) => (await w.sql.query("select dashboard_token t from events"))[0].t as string;

describe("human gate (evals 17, 28, 29, 30)", () => {
  it("eval 17: Final headcount ready, host has not approved => NOTHING to the caterer", async () => {
    const w = await setup({ guests: [G(1), G(2)], event: [["EV-01", "Dinner", 10, "host@example.com", 15, 45, "cat@x.com"]], replies: { yes } });
    await reply(w, "g1@x.com", "yes", 2); await at(w, 45); await at(w, 90);
    expect(await mails(w, "and kind='caterer'")).toHaveLength(0);
  });

  it("the approval token is stored hashed, not in clear", async () => {
    const w = await setup({ guests: [G(1)], event: [["EV-01", "D", 10, "host@example.com", 15, 45]] });
    await at(w, 45);
    const t = await tokenOf(w);
    const [ap] = await w.sql.query<any>("select token_hash from approvals");
    expect(ap.token_hash).not.toContain(t);
    expect(ap.token_hash).toHaveLength(64);
  });

  it("evals 28 and 29: approve => exactly ONE caterer email, [EV-01] subject, total only; second click sends nothing", async () => {
    const w = await setup({ guests: [G(1), G(2)], event: [["EV-01", "Dinner", 10, "host@example.com", 15, 45]], replies: { yes } });
    await reply(w, "g1@x.com", "yes", 2); await at(w, 45);
    const t = await tokenOf(w), d = await dash(w);
    const a = await approveHeadcount(w.sql, d, t, { ackEscalations: false, catererEmail: "cat@x.com", now: w.t0 });
    const b = await approveHeadcount(w.sql, d, t, { ackEscalations: false, catererEmail: "cat@x.com", now: w.t0 });
    const c = await approveHeadcount(w.sql, d, t, { ackEscalations: true, catererEmail: "other@x.com", now: w.t0 });
    expect(a).toMatchObject({ status: "sent", total: 2, to: "cat@x.com" });
    expect(b.status).toBe("already"); expect(c.status).toBe("already");
    const cm = await mails(w, "and kind='caterer'");
    expect(cm).toHaveLength(1);
    expect(cm[0].subject.startsWith("[EV-01] ")).toBe(true);
    expect(cm[0].to_address).toBe("cat@x.com");
    expect(cm[0].body).toBe("Headcount for Dinner: 2");
    expect(cm[0].body).not.toMatch(/Guest|g1@|veg|jain|peanut|G1/i); // no names, no dietary detail
    expect(cm[0].status).toBe("sent");
  });

  it("wrong or missing token never approves; bad caterer address is refused; caterer_email from the sheet is used", async () => {
    const w = await setup({ guests: [G(1)], event: [["EV-01", "D", 10, "host@example.com", 15, 45, "sheet@cat.com"]] });
    await at(w, 45);
    const d = await dash(w), t = await tokenOf(w);
    expect((await approveHeadcount(w.sql, d, "nope", { ackEscalations: false, catererEmail: "c@x.com", now: w.t0 })).status).toBe("invalid_token");
    expect((await approveHeadcount(w.sql, "bad-dash", t, { ackEscalations: false, now: w.t0 })).status).toBe("invalid_token");
    expect((await approveHeadcount(w.sql, d, t, { ackEscalations: false, now: w.t0 })).to).toBe("sheet@cat.com");
    expect(await mails(w, "and kind='caterer'")).toHaveLength(1);
  });

  it("no caterer address anywhere => refused, nothing sent", async () => {
    const w = await setup({ guests: [G(1)], event: [["EV-01", "D", 10, "host@example.com", 15, 45]] });
    await at(w, 45);
    expect((await approveHeadcount(w.sql, await dash(w), await tokenOf(w), { ackEscalations: false, now: w.t0 })).status).toBe("bad_caterer_email");
    expect(await mails(w, "and kind='caterer'")).toHaveLength(0);
  });

  it("eval 30 / O1: an open VIP escalation blocks approval until the host ticks the acknowledgement", async () => {
    const w = await setup({ guests: [G(1, "Yes"), G(2)], event: [["EV-01", "D", 10, "host@example.com", 15, 45]] });
    await at(w, 45);
    const d = await dash(w), t = await tokenOf(w);
    const ctx = await approvalContext(w.sql, d, t);
    expect(ctx!.openEscalations.map((e) => e.guest_id)).toEqual(["G1"]);
    expect((await approveHeadcount(w.sql, d, t, { ackEscalations: false, catererEmail: "c@x.com", now: w.t0 })).status).toBe("needs_ack");
    expect(await mails(w, "and kind='caterer'")).toHaveLength(0);
    expect((await approveHeadcount(w.sql, d, t, { ackEscalations: true, catererEmail: "c@x.com", now: w.t0 })).status).toBe("sent");
  });

  it("marking the escalation handled removes the open warning", async () => {
    const w = await setup({ guests: [G(1, "Yes")], event: [["EV-01", "D", 10, "host@example.com", 15, 45]] });
    await at(w, 45);
    const [g] = await w.sql.query<any>("select id from guests");
    await resolveEscalation(w.sql, w.eventPk, g.id, "called the VIP: not coming");
    expect((await approvalContext(w.sql, await dash(w), await tokenOf(w)))!.openEscalations).toHaveLength(0);
  });

  it("Hold keeps the number from going out; Release lets approval proceed", async () => {
    const w = await setup({ guests: [G(1)], event: [["EV-01", "D", 10, "host@example.com", 15, 45]] });
    await at(w, 45);
    const d = await dash(w), t = await tokenOf(w);
    await setHold(w.sql, w.eventPk, true, "waiting for client");
    expect((await approveHeadcount(w.sql, d, t, { ackEscalations: false, catererEmail: "c@x.com", now: w.t0 })).status).toBe("held");
    await setHold(w.sql, w.eventPk, false);
    expect((await approveHeadcount(w.sql, d, t, { ackEscalations: false, catererEmail: "c@x.com", now: w.t0 })).status).toBe("sent");
  });

  it("cannot approve while the event is still running", async () => {
    const w = await setup({ guests: [G(1)], event: [["EV-01", "D", 10, "host@example.com", 15, 45]] });
    expect((await approvalContext(w.sql, await dash(w), "x"))!.ap).toBeUndefined();
  });
});

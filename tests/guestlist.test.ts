import { describe, expect, it } from "vitest";
import { at, P, reply, setup } from "./engine-helpers";
import { decideVipExtra } from "../src/lib/engine/host";
import { addGuest, removeGuest, setVip } from "../src/lib/engine/guestlist";
import { approvalContext } from "../src/lib/engine/approve";

const G = (n: number, vip = "No") => [`G${String(n).padStart(3, "0")}`, `Guest ${n}`, `g${n}@x.com`, vip];
const ev = (cap: number) => [["EV-01", "Annual Client Dinner", cap, "host@example.com", 15, 45]];
const replies = { "vip three": P({ attendance: "coming", plus_ones: 2 }), "just me": P({ attendance: "coming", plus_ones: 0 }) };
const e0 = (w: any) => w.t0;
const get = async (w: any) => { const [e] = await w.sql.query("select * from events"); return e; };
const pk = async (w: any, id: string) => (await w.sql.query("select id from guests where guest_id = $1", [id]))[0].id as string;
const row = async (w: any, id: string) => (await w.sql.query("select * from guests where guest_id = $1", [id]))[0];

describe("host edits the guest list", () => {
  it("the owner's case: VIP wants 3 seats, the last open seat belongs to a guest; remove that guest, then allow", async () => {
    const w = await setup({ guests: [G(1, "Yes"), G(2, "Yes"), G(3), G(4)], event: ev(5), replies });
    await reply(w, "g3@x.com", "just me", 1);   // takes the one open seat
    await reply(w, "g1@x.com", "vip three", 2); // VIP + 2 => asks for 1 more than allowed
    const e = await get(w);
    const no = await decideVipExtra(w.sql, e, await pk(w, "G001"), "allow");
    expect(no.ok).toBe(false); expect(no.message).toMatch(/G003/);
    const rm = await removeGuest(w.sql, e, await pk(w, "G003"));
    expect(rm.ok).toBe(true);
    expect(await row(w, "G003")).toMatchObject({ removed_by_host: true, seats_given: 0, seat_status: "DECLINED" });
    const yes = await decideVipExtra(w.sql, await get(w), await pk(w, "G001"), "allow");
    expect(yes.ok).toBe(true);
    expect((await row(w, "G001")).seats_given).toBe(3);
  });

  it("a removed guest is never emailed again, and a waitlisted guest moves up", async () => {
    const w = await setup({ guests: [G(1, "Yes"), G(2), G(3)], event: ev(3), replies });
    await reply(w, "g2@x.com", "just me", 1);
    await reply(w, "g3@x.com", "just me", 2); // capacity 3, VIP reserves 2 => G003 waitlisted
    expect((await row(w, "G003")).seat_status).toBe("WAITLISTED");
    const r = await removeGuest(w.sql, await get(w), await pk(w, "G002"));
    expect(r.ok).toBe(true);
    expect((await row(w, "G003")).seat_status).toBe("ATTENDING");
    expect(await w.sql.query("select 1 from outbox where guest_pk = $1 and kind = 'moved_up'", [await pk(w, "G003")])).toHaveLength(1);
    await at(w, 30); // reminders would fire now
    expect(await w.sql.query("select 1 from outbox where guest_pk = $1 and kind in ('reminder','clarify') and status in ('queued','sent')", [await pk(w, "G002")])).toHaveLength(0);
    expect((await removeGuest(w.sql, await get(w), await pk(w, "G002"))).ok).toBe(false); // twice is refused
  });

  it("removal after the window closed changes the total the approve page uses; the caterer is not emailed", async () => {
    const w = await setup({ guests: [G(1), G(2)], event: ev(5), replies });
    await reply(w, "g1@x.com", "just me", 1); await reply(w, "g2@x.com", "just me", 2);
    await at(w, 46);
    const e = await get(w); expect(e.status).toBe("closed");
    const before = await approvalContext(w.sql, e.dashboard_token, null); expect(before!.total).toBe(2);
    expect((await removeGuest(w.sql, e, await pk(w, "G002"))).ok).toBe(true);
    expect((await approvalContext(w.sql, e.dashboard_token, null))!.total).toBe(1);
    expect(await w.sql.query("select 1 from outbox where kind = 'caterer'")).toHaveLength(0);
    expect((await get(w)).status).toBe("closed");
  });

  it("nothing can be edited after the caterer was told", async () => {
    const w = await setup({ guests: [G(1)], event: ev(5), replies });
    await w.sql.query("update events set status = 'approved'");
    expect((await removeGuest(w.sql, await get(w), await pk(w, "G001"))).ok).toBe(false);
    expect((await addGuest(w.sql, await get(w), { name: "N", email: "n@x.com", vip: false }, new Date())).ok).toBe(false);
  });

  it("adds a guest (invite queued, reminders scheduled) and a VIP (two seats reserved); refuses duplicates, bad emails and no room", async () => {
    const w = await setup({ guests: [G(1, "Yes"), G(2)], event: ev(4), replies });
    const e = await get(w), now = new Date(new Date(e0(w)).getTime());
    expect((await addGuest(w.sql, e, { name: "New", email: "bad", vip: false }, now)).ok).toBe(false);
    expect((await addGuest(w.sql, e, { name: "Dup", email: "G2@x.com", vip: false }, now)).ok).toBe(false);
    const a = await addGuest(w.sql, e, { name: "Added Guest", email: "added@x.com", vip: false }, now); expect(a.ok).toBe(true);
    const h = await row(w, "H01"); expect(h.vip).toBe(false);
    expect(await w.sql.query("select 1 from outbox where guest_pk = $1 and kind = 'invite'", [h.id])).toHaveLength(1);
    expect((await w.sql.query("select 1 from scheduled_actions where guest_pk = $1 and type = 'reminder'", [h.id])).length).toBeGreaterThan(0);
    const v = await addGuest(w.sql, e, { name: "New VIP", email: "vip2@x.com", vip: true }, now); expect(v.ok).toBe(true); // 2 VIPs x 2 = 4 = capacity
    const no = await addGuest(w.sql, e, { name: "Third VIP", email: "vip3@x.com", vip: true }, now); expect(no.ok).toBe(false); expect(no.message).toMatch(/reserved/);
  });

  it("make VIP / regular guest keeps seats legal", async () => {
    const w = await setup({ guests: [G(1), G(2)], event: ev(3), replies });
    const e = await get(w);
    expect((await setVip(w.sql, e, await pk(w, "G001"), true)).ok).toBe(true);
    expect((await setVip(w.sql, e, await pk(w, "G002"), true)).ok).toBe(false); // 2 VIPs need 4 seats, venue holds 3
    expect((await setVip(w.sql, e, await pk(w, "G001"), false)).ok).toBe(true);
  });
});

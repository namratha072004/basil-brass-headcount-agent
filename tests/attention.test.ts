import { describe, expect, it } from "vitest";
import { P, at, reply, setup } from "./engine-helpers";
import { loadAttention } from "../src/lib/engine/attention";
import { loadMyEvents } from "../src/lib/engine/myEvents";
import { flushOutbox, queueMail } from "../src/lib/engine/outbox";
import { dryRunAdapter } from "../src/lib/email/adapter";

describe("integration: Needs attention and All events queries run against the real schema", () => {
  it("lists a silent VIP, a VIP asking for extra guests and a blocked email; nothing for no events", async () => {
    process.env.ALLOWED_RECIPIENTS = "only@ok.test";
    const w = await setup({ guests: [["G001", "Vera VIP", "v@x.com", "Yes"], ["G002", "Vic VIP", "w@x.com", "Yes"]], event: [["EV-01", "Dinner", 10, "host@example.com", 15, 45]], replies: { many: P({ attendance: "coming", plus_ones: 3 }) } });
    await reply(w, "w@x.com", "many", 1);
    await queueMail(w.sql, { eventPk: w.eventPk, guestPk: null, keySuffix: "q", kind: "host_notice", to: "nobody@x.com", subject: "[EV-01] t", body: "b", dryRun: false });
    await flushOutbox(w.sql, { dry_run: dryRunAdapter }, 10);
    const a = await loadAttention(w.sql, [w.eventPk]);
    expect(a.extras.map((x: any) => x.guest_id)).toEqual(["G002"]); expect(a.extras[0].name).toBe("Vic VIP");
    expect(a.mail.map((m: any) => m.status)).toEqual(["blocked"]);
    await at(w, 50);
    const b = await loadAttention(w.sql, [w.eventPk]); expect(b.escalations.map((x: any) => x.guest_id)).toEqual(["G001"]);
    expect(await loadAttention(w.sql, [])).toEqual({ escalations: [], review: [], mail: [], extras: [] });
    delete process.env.ALLOWED_RECIPIENTS;
  });
  it("All events rows carry guests and seats given", async () => {
    const w = await setup({ guests: [["G001", "A", "a@x.com", "No"], ["G002", "B", "b@x.com", "No"]], replies: { yes: P({ attendance: "coming", plus_ones: 1 }) } });
    await reply(w, "a@x.com", "yes", 1);
    const [e] = await w.sql.query<any>("select dashboard_token from events"); const rows = await loadMyEvents(w.sql, [e.dashboard_token]);
    expect(rows).toHaveLength(1); expect(rows[0]).toMatchObject({ guests: 2, seats: 2 }); expect(await loadMyEvents(w.sql, [])).toEqual([]);
  });
});

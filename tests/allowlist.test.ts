import { afterEach, describe, expect, it } from "vitest";
import { allowlist, isAllowed } from "../src/lib/email/allowlist";
import { flushOutbox, queueMail } from "../src/lib/engine/outbox";
import { dryRunAdapter } from "../src/lib/email/adapter";
import { setup } from "./engine-helpers";
import { maskEmail } from "../src/components/MaskedText";

afterEach(() => { delete process.env.ALLOWED_RECIPIENTS; });
const spy = () => { const sent: string[] = []; return { sent, adapter: { name: "spy", async send(m: any) { sent.push(m.to); return { ok: true as const }; } } as any }; };

describe("ALLOWED_RECIPIENTS (live mode safety)", () => {
  it("parses exact addresses and @domain entries; empty means nothing is allowed", () => {
    const l = allowlist("A@x.com, @corp.test ;b@y.com");
    expect(isAllowed("a@x.com", l)).toBe(true); expect(isAllowed("someone@corp.test", l)).toBe(true); expect(isAllowed("Name <b@y.com>", l)).toBe(true);
    expect(isAllowed("c@x.com", l)).toBe(false); expect(isAllowed("a@x.com", allowlist(""))).toBe(false); expect(isAllowed("a@x.com", allowlist(undefined))).toBe(false);
  });
  it("* opens the list on purpose for every address; an empty list still allows nobody", () => {
    expect(isAllowed("anyone@anywhere.test", allowlist("*"))).toBe(true); expect(isAllowed("anyone@anywhere.test", allowlist(""))).toBe(false);
  });
  it("live send to an address NOT on the list is BLOCKED, recorded, audited and alerted; allowed ones are sent; dry-run rows are untouched", async () => {
    process.env.ALLOWED_RECIPIENTS = "ok@x.com";
    const w = await setup({ guests: [["G001", "A", "a@x.com", "No"]] });
    const q = (to: string, key: string, dry: boolean) => queueMail(w.sql, { eventPk: w.eventPk, guestPk: null, keySuffix: key, kind: "host_notice", to, subject: "[EV-01] t", body: "b", dryRun: dry });
    await q("ok@x.com", "1", false); await q("stranger@x.com", "2", false); await q("stranger2@x.com", "3", false); await q("demo@x.com", "4", true);
    const { sent, adapter } = spy();
    const r = await flushOutbox(w.sql, { dry_run: dryRunAdapter, live: async () => adapter }, 50);
    expect(sent).toEqual(["ok@x.com"]); expect(r.blocked).toBe(2);
    const rows = await w.sql.query<any>("select to_address, status, error, dry_run from outbox where kind='host_notice' order by to_address");
    expect(rows.find((x: any) => x.to_address === "stranger@x.com")).toMatchObject({ status: "blocked" }); expect(rows.find((x: any) => x.to_address === "stranger@x.com").error).toMatch(/not on ALLOWED_RECIPIENTS/);
    expect(rows.find((x: any) => x.to_address === "demo@x.com").status).toBe("sent"); // demo rows never touch the allowlist
    expect((await w.sql.query<any>("select 1 from host_review_queue where reason='email blocked'")).length).toBe(1); // ONE alert per event, not one per mail
    expect((await w.sql.query<any>("select 1 from audit_log where type='mail_blocked'")).length).toBe(2);
  });
  it("empty list: nothing is sent in live mode, with a clear message", async () => {
    const w = await setup({ guests: [["G001", "A", "a@x.com", "No"]] });
    await queueMail(w.sql, { eventPk: w.eventPk, guestPk: null, keySuffix: "z", kind: "host_notice", to: "ok@x.com", subject: "[EV-01] t", body: "b", dryRun: false });
    const { sent, adapter } = spy();
    const r = await flushOutbox(w.sql, { dry_run: dryRunAdapter, live: async () => adapter }, 50);
    expect(sent).toEqual([]); expect(r.blocked).toBe(1);
    expect((await w.sql.query<any>("select error from outbox where status='blocked'"))[0].error).toMatch(/ALLOWED_RECIPIENTS is empty/);
  });
  it("addresses are masked on screen", () => expect(maskEmail("neha.joshi@example.com")).toBe("n***@e***.com"));
});

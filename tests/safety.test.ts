import { afterEach, describe, expect, it, vi } from "vitest";
import { at, P, reply, setup } from "./engine-helpers";
import { liveConfirmed, liveSummary } from "../src/lib/engine/liveGuard";
import { makeWorkbook } from "./helpers";
import { DEFAULT_EMAIL_MODE } from "../src/lib/config";
import { issueApprovalToken, approveHeadcount } from "../src/lib/engine/approve";

const G = (n: number, vip = "No") => [`G${String(n).padStart(3, "0")}`, `Guest ${n}`, `g${n}@x.com`, vip];
const ev = (cap: number) => [["EV-01", "Annual Client Dinner", cap, "host@example.com", 15, 45]];
afterEach(() => vi.unstubAllGlobals());

describe("P0.1 live safety: the server mode decides; the count and first three addresses are shown before anything goes out", () => {
  it("with no EMAIL_MODE set the server is dry_run (nothing can be sent until the owner switches live on)", () => expect(DEFAULT_EMAIL_MODE).toBe("dry_run"));
  it("liveSummary counts the real emails and names the first three", () => {
    const s = liveSummary(makeWorkbook({ guests: [G(1), G(2), G(3), G(4), G(5)], event: ev(10) }))!;
    expect(s.emailCount).toBe(5); expect(s.firstAddresses).toEqual(["g1@x.com", "g2@x.com", "g3@x.com"]);
    expect(liveConfirmed(s, "5")).toBe(true); expect(liveConfirmed(s, "4")).toBe(false); expect(liveConfirmed(s, undefined)).toBe(false);
  });
  it("an invalid file has no live summary (nothing would go out)", () => expect(liveSummary(makeWorkbook({ guests: [] , event: ev(10) }))).toBeNull());
});

describe("P0.2 demo mode makes ZERO outbound mail or network calls", () => {
  it("upload, replies, reminders, close, approve: no fetch, no live adapter", async () => {
    const fetchSpy = vi.fn(() => { throw new Error("NETWORK CALL IN DEMO MODE"); });
    vi.stubGlobal("fetch", fetchSpy);
    const liveSpy = vi.fn(async () => { throw new Error("LIVE ADAPTER USED IN DEMO MODE"); });
    const w = await setup({ guests: [G(1, "Yes"), G(2), G(3)], event: ev(10), replies: { yes: P({ attendance: "coming", plus_ones: 0 }) } });
    await reply(w, "g2@x.com", "yes", 1); await at(w, 16); await at(w, 31); await at(w, 50);
    const [e] = await w.sql.query<any>("select dashboard_token, email_mode from events"); expect(e.email_mode).toBe("dry_run");
    const t = await issueApprovalToken(w.sql, e.dashboard_token);
    await approveHeadcount(w.sql, e.dashboard_token, t!, { ackEscalations: true, catererEmail: "caterer@example.com", now: new Date(), live: liveSpy });
    expect(fetchSpy).not.toHaveBeenCalled(); expect(liveSpy).not.toHaveBeenCalled();
    const sent = await w.sql.query<any>("select count(*)::int n from outbox where not dry_run"); expect(sent[0].n).toBe(0);
    expect((await w.sql.query<any>("select count(*)::int n from outbox where kind = 'caterer'"))[0].n).toBe(1);
  });
});

import { describe, expect, it } from "vitest";
import { P, scriptedReader, setup } from "./engine-helpers";
import { matchReply, processInbound, storeInbound } from "../src/lib/engine/replies";

const G = (n: number, email: string, vip = "No") => [`G${String(n).padStart(3, "0")}`, `Guest ${n}`, email, vip];
const ev = [["EV-01", "Annual Client Dinner", 10, "host@example.com", 15, 45]];

describe("reply matching: thread first, then sender + [EV-xx], ambiguous to host review", () => {
  it("a reply in guest 2's thread is matched to guest 2 even when it comes from a different address (and from a colleague who shares the domain)", async () => {
    const w = await setup({ guests: [G(1, "one@corp.test"), G(2, "two@corp.test")], event: ev, replies: { yes: P({ attendance: "coming", plus_ones: 0 }) } });
    const [g2] = await w.sql.query<any>("select id from guests where guest_id = 'G002'");
    await w.sql.query("update outbox set thread_id = 'thread-G2', status = 'sent' where guest_pk = $1", [g2.id]);
    // arrives from G1's address, but it is a reply inside G2's conversation
    const m = await matchReply(w.sql, "one@corp.test", "Re: [EV-01] You are invited", "thread-G2");
    expect(m.kind).toBe("ok"); expect((m as any).guest.guest_id).toBe("G002");
    // from a totally different address, thread still wins
    expect((await matchReply(w.sql, "assistant@elsewhere.test", "Re: [EV-01] You are invited", "thread-G2") as any).guest.guest_id).toBe("G002");
    // the whole path: stored with the thread id, processed, applied to G002 and NOT to G001
    const id = await storeInbound(w.sql, { from: "assistant@elsewhere.test", subject: "Re: [EV-01] You are invited", body: "yes", receivedAt: new Date(w.t0.getTime() + 1000), threadId: "thread-G2" });
    await processInbound({ sql: w.sql, reader: w.reader }, id!);
    const st = await w.sql.query<any>("select guest_id, reply_status from guests order by position"); expect(st.map((x: any) => x.reply_status)).toEqual(["no_reply", "coming"]);
  });
  it("no thread: falls back to sender + [EV-xx]; an unknown sender is 'unmatched', never guessed", async () => {
    const w = await setup({ guests: [G(1, "one@corp.test"), G(2, "two@corp.test")], event: ev });
    expect((await matchReply(w.sql, "two@corp.test", "Re: [EV-01] x", null) as any).guest.guest_id).toBe("G002");
    const none = await matchReply(w.sql, "stranger@corp.test", "Re: [EV-01] x", "thread-unknown"); expect(none.kind).toBe("none"); expect((none as any).replyKind).toBe("unmatched");
  });
  it("the same address in two running events with no thread and no ref is AMBIGUOUS and goes to host review", async () => {
    const { handleUpload } = await import("../src/lib/engine/upload"); const { makeWorkbook } = await import("./helpers");
    const w = await setup({ guests: [G(1, "shared@corp.test")], event: ev });
    await handleUpload(w.sql, makeWorkbook({ guests: [G(1, "shared@corp.test")], event: [["EV-02", "Second", 10, "host@example.com", 15, 45]] }), { now: w.t0, emailMode: "dry_run" });
    const m = await matchReply(w.sql, "shared@corp.test", "Re: hello", null); expect(m.kind).toBe("none"); expect((m as any).replyKind).toBe("ambiguous");
  });
});

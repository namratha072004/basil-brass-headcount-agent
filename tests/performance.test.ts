// Performance tests (Atlassian guide: response time under a workload, a large amount of data). Budgets are generous so CI machines do not flake;
// they catch an accidental O(n^2) or a per-row database round trip, which is what once made a 120-guest upload time out.
import { describe, expect, it } from "vitest";
import { allocateSeats } from "../src/lib/logic/seating";
import { buildTally } from "../src/lib/logic/tally";
import { parseWorkbook, validateIntake } from "../src/lib/intake/validate";
import { makeWorkbook } from "./helpers";
import { handleUpload } from "../src/lib/engine/upload";
import { createTestDb } from "../src/lib/db";
import { P, reply, scriptedReader } from "./engine-helpers";
import { tick } from "../src/lib/engine/tick";

const ms = async (f: () => unknown | Promise<unknown>) => { const t = performance.now(); await f(); return performance.now() - t; };

describe("performance budgets", () => {
  it("validates a 5,000-row guest sheet in under 3 s", async () => {
    const guests = Array.from({ length: 5000 }, (_, i) => [`G${i}`, `Guest ${i}`, `g${i}@x.com`, i % 20 === 0 ? "Yes" : "No"]);
    const buf = makeWorkbook({ guests, event: [["EV-1", "Big", 4000, "host@example.com", 15, 45]] });
    const t = await ms(() => expect(validateIntake(parseWorkbook(buf)).ok).toBe(true)); expect(t).toBeLessThan(3000);
  });
  it("allocates seats and builds the tally for 5,000 guests in under 1 s, never above capacity", async () => {
    const g = Array.from({ length: 5000 }, (_, i) => ({ guestId: `G${i}`, vip: i % 25 === 0, replyStatus: "coming" as const, plusOnes: i % 3, people: [], replyTime: new Date(i), order: i }));
    let res: any; const t = await ms(() => { res = allocateSeats(g as any, 3000, true); buildTally(g as any, res.results); });
    expect(t).toBeLessThan(1000); expect(res.results.reduce((n: number, r: any) => n + r.seatsGiven, 0)).toBeLessThanOrEqual(3000);
  });
  it("a full 120-guest event (upload, 100 replies, close, Final headcount) completes in under 30 s", async () => {
    const sql = await createTestDb(); const t0 = new Date("2026-12-01T10:00:00Z");
    const guests = Array.from({ length: 120 }, (_, i) => [`G${String(i + 1).padStart(3, "0")}`, `Guest ${i + 1}`, `g${i + 1}@x.com`, i < 10 ? "Yes" : "No"]);
    const t = await ms(async () => {
      const up = await handleUpload(sql, makeWorkbook({ guests, event: [["EV-1", "Big", 100, "host@example.com", 30, 120]] }), { now: t0, emailMode: "dry_run" }); expect(up.ok).toBe(true);
      const w = { sql, t0, reader: scriptedReader({ yes: P({ attendance: "coming", plus_ones: 0 }) }), eventPk: up.eventPk!, clock: { min: 0 } } as any;
      for (let i = 0; i < 100; i++) await reply(w, `g${i + 1}@x.com`, "yes", 1 + (i % 20));
      await sql.query("update events set clock_offset_seconds = $1", [130 * 60]); await tick({ sql, reader: w.reader, now: t0 });
    });
    expect(t).toBeLessThan(30000);
    expect((await sql.query<any>("select count(*)::int n from outbox where kind='final_headcount'"))[0].n).toBe(1);
    expect((await sql.query<any>("select sum(seats_given)::int s from guests"))[0].s).toBeLessThanOrEqual(100);
  }, 60000);
});

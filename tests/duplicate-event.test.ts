import { describe, expect, it } from "vitest";
import { setup } from "./engine-helpers";
import { makeWorkbook } from "./helpers";
import { handleUpload } from "../src/lib/engine/upload";

const ev = (id: string) => [[id, "Annual Client Dinner", 10, "host@example.com", 15, 45]];
const up = (w: any, id: string) => handleUpload(w.sql, makeWorkbook({ guests: [["G001", "Neha Joshi", "neha@example.test", "Yes"]], event: ev(id) }), { now: new Date("2026-12-01T10:05:00Z"), emailMode: "dry_run" });

describe("a repeated event ID is flagged, never blocked (automated testers re-upload the same file)", () => {
  it("the same file twice starts two separate events and warns about the earlier one", async () => {
    const w = await setup({ event: ev("EV-01") });
    const r = await up(w, "EV-01");
    expect(r.ok).toBe(true); expect(r.eventPk).not.toBe(w.eventPk);
    expect(r.warnings.join(" ")).toMatch(/Event ID EV-01 was already uploaded .*still running/);
    expect(r.duplicates?.[0]).toMatchObject({ eventId: "EV-01", status: "running" });
    expect((await w.sql.query<any>("select count(*)::int n from events"))[0].n).toBe(2);
    // the warning is stored with the new event so the board can show it
    const [row] = await w.sql.query<any>("select warnings from events where id = $1", [r.eventPk]);
    expect(JSON.stringify(row.warnings)).toMatch(/already uploaded/);
    // the earlier event is untouched
    expect((await w.sql.query<any>("select status from events where id = $1", [w.eventPk]))[0].status).toBe("running");
  });
  it("is case and space insensitive, and a different ID gives no warning", async () => {
    const w = await setup({ event: ev("EV-01") });
    expect((await up(w, " ev-01 ")).warnings.join(" ")).toMatch(/already uploaded/);
    const other = await up(w, "EV-02"); expect(other.ok).toBe(true); expect(other.warnings.join(" ")).not.toMatch(/already uploaded/);
  });
  it("a stopped event is not reported as a clash", async () => {
    const w = await setup({ event: ev("EV-01") });
    await w.sql.query("update events set status = 'stopped'");
    const r = await up(w, "EV-01"); expect(r.ok).toBe(true); expect(r.warnings.join(" ")).not.toMatch(/already uploaded/);
  });
  it("a finished event (awaiting approval) is reported, and the new upload still starts", async () => {
    const w = await setup({ event: ev("EV-01") });
    await w.sql.query("update events set status = 'closed'");
    const r = await up(w, "EV-01"); expect(r.ok).toBe(true); expect(r.warnings.join(" ")).toMatch(/waiting for approval/);
  });
  it("cancelling the earlier event still works", async () => {
    const { stopEvent } = await import("../src/lib/engine/host");
    const w = await setup({ event: ev("EV-01") });
    await w.sql.query("update events set status = 'closed'");
    await stopEvent(w.sql, w.eventPk);
    expect((await w.sql.query<any>("select status from events where id = $1", [w.eventPk]))[0].status).toBe("stopped");
  });
});

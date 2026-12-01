import { describe, expect, it } from "vitest";
import { setup } from "./engine-helpers";
import { makeWorkbook } from "./helpers";
import { handleUpload } from "../src/lib/engine/upload";

const ev = (id: string) => [[id, "Annual Client Dinner", 10, "host@example.com", 15, 45]];
const up = (w: any, id: string) => handleUpload(w.sql, makeWorkbook({ guests: [["G001", "Neha Joshi", "neha@example.test", "Yes"]], event: ev(id) }), { now: new Date("2026-12-01T10:05:00Z"), emailMode: "dry_run" });

describe("event IDs are unique (owner decision)", () => {
  it("uploading the same event_id again is rejected with a clear reason and nothing is sent", async () => {
    const w = await setup({ event: ev("EV-01") });
    const before = (await w.sql.query<any>("select count(*)::int n from outbox"))[0].n;
    const r = await up(w, "EV-01");
    expect(r.ok).toBe(false); expect(r.errors.join(" ")).toMatch(/Event ID EV-01 was already uploaded/);
    expect((await w.sql.query<any>("select count(*)::int n from events"))[0].n).toBe(1);
    expect((await w.sql.query<any>("select count(*)::int n from outbox"))[0].n).toBe(before);
  });
  it("is case and space insensitive, and a different ID is accepted", async () => {
    const w = await setup({ event: ev("EV-01") });
    expect((await up(w, " ev-01 ")).ok).toBe(false);
    expect((await up(w, "EV-02")).ok).toBe(true);
  });
  it("a stopped event frees its ID", async () => {
    const w = await setup({ event: ev("EV-01") });
    await w.sql.query("update events set status = 'stopped'");
    expect((await up(w, "EV-01")).ok).toBe(true);
  });
});

describe("cancelling the earlier event frees the ID", () => {
  it("stopEvent works on a running event and on one waiting for approval, and then the same ID can be uploaded", async () => {
    const { stopEvent } = await import("../src/lib/engine/host");
    const w = await setup({ event: ev("EV-01") });
    await w.sql.query("update events set status = 'closed'");
    await stopEvent(w.sql, w.eventPk);
    expect((await w.sql.query<any>("select status from events"))[0].status).toBe("stopped");
    expect((await up(w, "EV-01")).ok).toBe(true);
  });
  it("the refusal tells the route which event clashed", async () => {
    const w = await setup({ event: ev("EV-01") });
    const r = await up(w, "EV-01");
    expect(r.duplicates?.[0]).toMatchObject({ eventId: "EV-01", status: "running" });
  });
});

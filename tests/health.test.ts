import { afterEach, describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { createTestDb } from "../src/lib/db";
import { loadHealth } from "../src/lib/engine/health";
import { buildAttendanceWorkbook } from "../src/lib/logic/attendanceFile";
import { setup } from "./engine-helpers";
import { flushOutbox, queueMail } from "../src/lib/engine/outbox";
import { dryRunAdapter } from "../src/lib/email/adapter";

const SAVED = { ...process.env };
afterEach(() => { process.env = { ...SAVED }; });

describe("system health", () => {
  it("reports database, email, reader and outbox counts; never a key, an address or a name", async () => {
    process.env.EMAIL_MODE = "live"; process.env.GEMINI_API_KEY = "KEY-SECRET-123"; process.env.GMAIL_REFRESH_TOKEN = "REFRESH-SECRET-456"; process.env.GMAIL_SENDER_ADDRESS = "sender.private@corp.test";
    process.env.GOOGLE_CLIENT_ID = "cid"; process.env.GOOGLE_CLIENT_SECRET = "CLIENT-SECRET-789"; process.env.ALLOWED_RECIPIENTS = "ok@corp.test"; delete process.env.READER_PROVIDER;
    const w = await setup({ guests: [["G001", "Secret Name", "secret.guest@corp.test", "No"]] });
    await queueMail(w.sql, { eventPk: w.eventPk, guestPk: null, keySuffix: "b", kind: "host_notice", to: "stranger@corp.test", subject: "[EV-01] x", body: "b", dryRun: false });
    await flushOutbox(w.sql, { dry_run: dryRunAdapter }, 10); // blocked: not on the list
    const h = await loadHealth(w.sql);
    expect(h.database.ok).toBe(true); expect(h.email).toMatchObject({ mode: "live", gmailConnected: true, allowlist: "1 entry" });
    expect(h.reader).toMatchObject({ provider: "gemini", keyConfigured: true, callsAllowed: true }); expect(h.outbox.blocked).toBe(1); expect(h.status).toBe("warn");
    const json = JSON.stringify(h);
    for (const secret of ["KEY-SECRET-123", "REFRESH-SECRET-456", "CLIENT-SECRET-789", "sender.private@corp.test", "secret.guest@corp.test", "Secret Name", "stranger@corp.test"]) expect(json).not.toContain(secret);
  });
  it("a missing database is reported as down, not as a crash", async () => { const h = await loadHealth(null); expect(h.database.ok).toBe(false); expect(h.status).toBe("bad"); });
  it("empty allowed list in live mode is a warning", async () => {
    process.env.EMAIL_MODE = "live"; delete process.env.ALLOWED_RECIPIENTS; const h = await loadHealth(await createTestDb());
    expect(h.email.allowlist).toBe("empty"); expect(h.email.level).toBe("warn");
  });
});

describe("attendance Excel file", () => {
  it("has an Attendance and a Summary sheet, one row per guest with a reason, and no email address", () => {
    const g = (o: any) => ({ vip: false, reply_status: "no_reply", seat_status: "NO_REPLY", seats_given: 0, plus_ones: 0, waitlisted_plus_ones: 0, vip_extra_plus_ones: 0, reminders_sent: 2, clarify_sent: 0, people: [], ...o });
    const buf = buildAttendanceWorkbook({ eventId: "EV-01", eventName: "Dinner", closed: true, capacity: 10, total: 2, diets: { veg: 1, non_veg: 1, jain: 0, not_stated: 0 }, allergies: [{ text: "peanuts", count: 1 }],
      guests: [g({ guest_id: "G001", name: "A", vip: true, seat_status: "ATTENDING", reply_status: "coming", seats_given: 2, people: [{ diet: "veg", allergy: null }, { diet: "non_veg", allergy: "peanuts" }] }), g({ guest_id: "G002", name: "B" })] });
    const wb = XLSX.read(buf, { type: "buffer" }); expect(wb.SheetNames).toEqual(["Attendance", "Summary"]);
    const rows = XLSX.utils.sheet_to_json<any>(wb.Sheets.Attendance!); expect(rows).toHaveLength(2); expect(rows[0]).toMatchObject({ guest_id: "G001", decision: "Seated", seats: 2 }); expect(rows[1].reason).toMatch(/No reply after 2 reminders/);
    expect(JSON.stringify(XLSX.utils.sheet_to_json(wb.Sheets.Summary!, { header: 1 }))).toMatch(/Total headcount.*2/); expect(JSON.stringify(rows)).not.toContain("@");
  });
});

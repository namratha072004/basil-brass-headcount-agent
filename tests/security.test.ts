// Security and negative tests (Atlassian guide: "try to break your app"; "check if someone can compromise data or reach a resource they should not").
import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { csvSafe } from "../src/lib/logic/csv";
import { buildAttendanceWorkbook } from "../src/lib/logic/attendanceFile";
import { handleUpload } from "../src/lib/engine/upload";
import { createTestDb } from "../src/lib/db";
import { makeWorkbook } from "./helpers";
import { approveHeadcount, approvalContext } from "../src/lib/engine/approve";
import { at, setup } from "./engine-helpers";
import { parseWorkbook, validateIntake } from "../src/lib/intake/validate";

describe("formula injection in exports", () => {
  it("CSV cells that start with = + - @ are neutralised", () => {
    for (const bad of ['=HYPERLINK("http://evil","x")', "+1+1", "-2+3", "@SUM(A1)"]) expect(csvSafe(bad).replace(/^"/, "").startsWith("'")).toBe(true);
    expect(csvSafe("Priya Nair")).toBe("Priya Nair"); expect(csvSafe('a,"b"')).toBe('"a,""b"""');
  });
  it("the Excel export stores a hostile name as text, never as a formula", () => {
    const g = { vip: false, reply_status: "no_reply", seat_status: "NO_REPLY", seats_given: 0, plus_ones: 0, waitlisted_plus_ones: 0, vip_extra_plus_ones: 0, reminders_sent: 0, clarify_sent: 0, guest_id: "G001", name: '=HYPERLINK("http://evil","click")' };
    const wb = XLSX.read(buildAttendanceWorkbook({ eventId: "E", eventName: "E", closed: true, capacity: 1, total: 0, diets: { veg: 0, non_veg: 0, jain: 0, not_stated: 0 }, allergies: [], guests: [g] }), { type: "buffer" });
    const cell = wb.Sheets.Attendance!.B2!; expect(cell.t).toBe("s"); expect(cell.f).toBeUndefined();
  });
});

describe("hostile data in the guest file", () => {
  it("SQL-looking and HTML-looking names are stored as plain text and break nothing", async () => {
    const sql = await createTestDb();
    const evil = [["G001", "Robert'); DROP TABLE guests;--", "r@x.com", "No"], ["G002", "<img src=x onerror=alert(1)>", "i@x.com", "No"], ["G003", "名前 😀 ‮evil", "u@x.com", "No"]];
    const r = await handleUpload(sql, makeWorkbook({ guests: evil, event: [["EV-9", "Dinner", 10, "host@example.com", 15, 45]] }), { now: new Date(), emailMode: "dry_run" });
    expect(r.ok).toBe(true);
    expect((await sql.query<any>("select count(*)::int n from guests"))[0].n).toBe(3); // the table is still there
    expect((await sql.query<any>("select name from guest_contacts order by name")).map((x: any) => x.name)).toContain("Robert'); DROP TABLE guests;--");
  });
  it("an email with a header-injection newline is rejected", () => {
    const r = validateIntake(parseWorkbook(makeWorkbook({ guests: [["G001", "A", "a@x.com\r\nBcc: evil@x.com", "No"]], event: [["EV-1", "D", 5, "host@example.com", 15, 45]] })));
    expect(r.ok).toBe(false); expect(r.errors.join(" ")).toMatch(/not a valid email/);
  });
  it("a file that is not Excel, an empty file and garbage bytes are rejected, never crash", () => {
    for (const buf of [Buffer.from("not excel"), Buffer.alloc(0), Buffer.from([0x50, 0x4b, 0x03, 0x04, 0xff, 0xff])]) expect(validateIntake(parseWorkbook(buf)).ok).toBe(false);
  });
});

describe("access control (no login: the secret link and the single-use token are the only keys)", () => {
  it("dashboard tokens are long and unique; an unknown token and a wrong approval token open nothing", async () => {
    const a = await setup({ guests: [["G001", "A", "a@x.com", "No"]] }); const b = await setup({ guests: [["G001", "A", "a@x.com", "No"]] });
    const [ta] = await a.sql.query<any>("select dashboard_token t from events"); const [tb] = await b.sql.query<any>("select dashboard_token t from events");
    expect(ta.t).toMatch(/^[A-Za-z0-9_-]{24,}$/); expect(ta.t).not.toBe(tb.t);
    expect(await approvalContext(a.sql, "no-such-token", "x")).toBeNull();
    await at(a, 50);
    const wrong = await approveHeadcount(a.sql, ta.t, "guess-guess-guess", { ackEscalations: true, catererEmail: "c@example.com", now: new Date() }); expect(wrong.status).toBe("invalid_token");
    expect((await a.sql.query<any>("select 1 from outbox where kind='caterer'")).length).toBe(0);
  });
  it("the approval token is stored only as a hash", async () => {
    const w = await setup({ guests: [["G001", "A", "a@x.com", "No"]] }); await at(w, 50);
    const [row] = await w.sql.query<any>("select token_hash from approvals"); expect(row.token_hash).toMatch(/^[0-9a-f]{64}$/);
  });
});

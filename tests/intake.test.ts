import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { parseWorkbook, validateIntake } from "../src/lib/intake/validate";
import { GUEST_HEADER, makeWorkbook } from "./helpers";

const run = (b: Buffer) => validateIntake(parseWorkbook(b));
const errs = (b: Buffer) => run(b).errors.join(" | ");

describe("intake validation (case rule 13, O2, O4, O13)", () => {
  it("accepts the owner's template file as-is", () => {
    const r = run(readFileSync("samples/BasilBrass_Input_Template.xlsx"));
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.guests).toHaveLength(1);
    expect(r.guests![0]).toMatchObject({ guestId: "G001", vip: true });
    expect(r.event).toMatchObject({ eventId: "EV-01", venueCapacity: 60, reminderGapMinutes: 15, rsvpWindowMinutes: 45 });
  });

  it("reads other values, nothing hard-coded (gap 20, window 60)", () => {
    const r = run(makeWorkbook({ event: [["EV-77", "Offsite", 80, "boss@corp.in", 20, 60]] }));
    expect(r.ok).toBe(true);
    expect(r.event).toMatchObject({ eventId: "EV-77", venueCapacity: 80, reminderGapMinutes: 20, rsvpWindowMinutes: 60, hostEmail: "boss@corp.in" });
  });

  it("blocks a missing Guests sheet and names it", () => {
    const r = run(makeWorkbook({ guests: null }));
    expect(r.ok).toBe(false);
    expect(r.errors.join()).toContain('"Guests" is missing');
    expect(r.hostEmailForNotice).toBe("host@example.com");
  });

  it("blocks a missing Event sheet", () => {
    expect(errs(makeWorkbook({ event: null }))).toContain('"Event" is missing');
  });

  it("blocks an empty guest list", () => {
    expect(errs(makeWorkbook({ guests: [] }))).toContain("guest list is empty");
  });

  it("blocks the WHOLE file when one guest has no email", () => {
    const r = run(makeWorkbook({ guests: [["G001", "A", "a@x.com", "No"], ["G002", "B", "", "No"]] }));
    expect(r.ok).toBe(false);
    expect(r.guests).toBeUndefined();
    expect(r.errors.join()).toContain("G002 (row 3): email is missing");
  });

  it("O2: empty host_email is a loud error and no host address to notify", () => {
    const r = run(makeWorkbook({ event: [["EV-01", "Dinner", 60, "", 15, 45]] }));
    expect(r.ok).toBe(false);
    expect(r.errors.join()).toContain("host_email is empty");
    expect(r.hostEmailForNotice).toBeNull();
  });

  it("O13: duplicate guest_id and duplicate email (case-insensitive)", () => {
    const r = run(makeWorkbook({ guests: [["G001", "A", "a@x.com", "No"], ["G001", "B", "b@x.com", "No"], ["G003", "C", "A@X.com", "No"]] }));
    expect(r.errors.join()).toContain("duplicate guest_id");
    expect(r.errors.join()).toContain("duplicate email");
  });

  it("O13: vip must be Yes/No case-insensitively; blank is No; Maybe is an error", () => {
    const ok = run(makeWorkbook({ guests: [["G1", "A", "a@x.com", "yes"], ["G2", "B", "b@x.com", "NO"], ["G3", "C", "c@x.com", ""]] }));
    expect(ok.ok).toBe(true);
    expect(ok.guests!.map((g) => g.vip)).toEqual([true, false, false]);
    expect(errs(makeWorkbook({ guests: [["G1", "A", "a@x.com", "Maybe"]] }))).toContain('vip "Maybe"');
  });

  it.each([
    ["non-numeric capacity", [["EV-01", "D", "sixty", "h@x.com", 15, 45]], "venue_capacity"],
    ["zero capacity", [["EV-01", "D", 0, "h@x.com", 15, 45]], "venue_capacity"],
    ["zero gap", [["EV-01", "D", 60, "h@x.com", 0, 45]], "reminder_gap_minutes"],
    ["non-numeric window", [["EV-01", "D", 60, "h@x.com", 15, "soon"]], "rsvp_window_minutes"],
    ["fractional capacity", [["EV-01", "D", 60.5, "h@x.com", 15, 45]], "venue_capacity"],
  ])("O13: %s is blocked", (_n, event, col) => {
    expect(errs(makeWorkbook({ event: event as any }))).toContain(col);
  });

  it("O13: window shorter than gap is blocked; equal is only a warning", () => {
    expect(errs(makeWorkbook({ event: [["EV-01", "D", 60, "h@x.com", 30, 20]] }))).toContain("shorter than the reminder gap");
    const eq = run(makeWorkbook({ event: [["EV-01", "D", 60, "h@x.com", 30, 30]] }));
    expect(eq.ok).toBe(true);
    expect(eq.warnings.join()).toContain("no reminder will be sent");
  });

  it("O13: window above 120 minutes warns only (eval 37)", () => {
    const r = run(makeWorkbook({ event: [["EV-01", "D", 60, "h@x.com", 15, 180]] }));
    expect(r.ok).toBe(true);
    expect(r.warnings.join()).toContain("two hours");
  });

  it("O4: capacity smaller than two seats per VIP blocks the file (15 VIPs, capacity 29)", () => {
    const guests = Array.from({ length: 15 }, (_, i) => [`G${i + 1}`, `N${i}`, `g${i}@x.com`, "Yes"]);
    const r = run(makeWorkbook({ guests, event: [["EV-01", "D", 29, "h@x.com", 15, 45]] }));
    expect(r.ok).toBe(false);
    expect(r.errors.join()).toContain("capacity is smaller than two seats per VIP");
    expect(run(makeWorkbook({ guests, event: [["EV-01", "D", 30, "h@x.com", 15, 45]] })).ok).toBe(true);
  });

  it("collects ALL problems at once, not just the first", () => {
    const r = run(makeWorkbook({ guests: [["", "A", "bad", "x"]], event: [["", "", "x", "", 0, 0]] }));
    expect(r.errors.length).toBeGreaterThanOrEqual(8);
  });

  it("rejects bracket characters in event_id (it goes into every subject)", () => {
    expect(errs(makeWorkbook({ event: [["EV[1]", "D", 60, "h@x.com", 15, 45]] }))).toContain("event_id");
  });

  it("reports an unreadable file loudly", () => {
    const r = validateIntake(parseWorkbook(Buffer.from("not an excel file at all")));
    expect(r.ok).toBe(false);
  });

  it("accepts an optional caterer_email column (O1) and rejects a bad one", () => {
    const hdr = ["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes", "caterer_email"];
    const ok = run(makeWorkbook({ eventHeader: hdr, event: [["EV-01", "D", 60, "h@x.com", 15, 45, "cat@x.com"]] }));
    expect(ok.event?.catererEmail).toBe("cat@x.com");
    expect(errs(makeWorkbook({ eventHeader: hdr, event: [["EV-01", "D", 60, "h@x.com", 15, 45, "nope"]] }))).toContain("caterer_email");
  });
});

describe("one file is one event (default); several only with ALLOW_MULTI_EVENT_FILE", () => {
  it("default: two Event rows are rejected with a clear message", () => {
    const r = run(makeWorkbook({ event: [["EV-A", "A", 8, "host@example.com", 15, 45], ["EV-B", "B", 8, "host@example.com", 15, 45]] }));
    expect(r.ok).toBe(false); expect(r.errors.join(" ")).toMatch(/exactly one \(one event per file\)/); expect(r.plans).toBeUndefined();
  });
  it("errors name the sheet, the row and the column", () => {
    const r = run(makeWorkbook({ guests: [["G001", "A", "", "No"]] }));
    expect(r.errors.join(" ")).toMatch(/Guests sheet, G001 \(row 2\): email is missing\. \(column email\)/);
    expect(run(makeWorkbook({ event: [["EV-A", "A", "sixty", "host@example.com", 15, 45]] })).errors.join(" ")).toMatch(/Event sheet, row 2: venue_capacity/);
  });
});
const runMulti = (b: Buffer) => validateIntake(parseWorkbook(b), { allowMultiEvent: true });
describe("flag on: a file may hold several events", () => {
  const two = [["EV-A", "Dinner A", 8, "host@example.com", 15, 45], ["EV-B", "Lunch B", 10, "host@example.com", 20, 60]];
  it("two events + guests with event_id => both accepted, guests split correctly", () => {
    const r = runMulti(makeWorkbook({ guestHeader: [...GUEST_HEADER, "event_id"], guests: [["G001", "A One", "a1@x.com", "Yes", "EV-A"], ["G002", "A Two", "a2@x.com", "No", "EV-A"], ["G001", "B One", "b1@x.com", "No", "EV-B"]], event: two }));
    expect(r.ok).toBe(true);
    expect(r.plans?.map((p) => [p.event.eventId, p.guests.length])).toEqual([["EV-A", 2], ["EV-B", 1]]);
  });
  it("two events but no event_id column => rejected, says why", () => {
    const r = runMulti(makeWorkbook({ event: two }));
    expect(r.ok).toBe(false);
    expect(r.errors.join(" ")).toMatch(/event_id column/);
  });
  it("a guest pointing at an unknown event, an event with no guests and a repeated event_id are each reported", () => {
    const r = runMulti(makeWorkbook({ guestHeader: [...GUEST_HEADER, "event_id"], guests: [["G001", "A One", "a1@x.com", "No", "EV-Z"]], event: two }));
    expect(r.ok).toBe(false);
    const t = r.errors.join(" | ");
    expect(t).toMatch(/event_id "EV-Z" is not on the Event sheet/); expect(t).toMatch(/Event EV-A: no guests/);
    expect(runMulti(makeWorkbook({ event: [two[0]!, two[0]!] })).errors.join(" ")).toMatch(/appears more than once/);
  });
  it("one bad event stops the whole file (nothing starts)", () => {
    const r = runMulti(makeWorkbook({ guestHeader: [...GUEST_HEADER, "event_id"], guests: [["G001", "A", "a@x.com", "Yes", "EV-A"], ["G002", "B", "b@x.com", "No", "EV-B"]], event: [["EV-A", "A", 1, "host@example.com", 15, 45], two[1]!] }));
    expect(r.ok).toBe(false); expect(r.errors.join(" ")).toMatch(/Event EV-A: capacity is smaller/);
  });
});

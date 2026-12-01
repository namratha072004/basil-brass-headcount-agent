import { describe, expect, it } from "vitest";
import { escalation, finalHeadcount } from "../src/lib/templates";
import { buildTally } from "../src/lib/logic/tally";
import { allocateSeats } from "../src/lib/logic/seating";
import type { AllocGuest } from "../src/lib/logic/types";

const g = (id: string, st: AllocGuest["replyStatus"], plus = 0, vip = false, t = 1): AllocGuest => ({ guestId: id, vip, replyStatus: st, plusOnes: plus, people: [], replyTime: st === "coming" ? new Date(2026, 11, 1, 10, t) : null, order: t });

describe("host email composers (eval 15, rules 10 to 12)", () => {
  const guests = [g("G001", "coming", 1), g("G002", "declined"), g("G003", "coming", 0, false, 5), g("G004", "no_reply", 0, true)];
  const tally = buildTally(guests, allocateSeats(guests, 3, true).results);

  it("subject is exactly [EV-01] Final headcount and lines are in the case's form", () => {
    const m = finalHeadcount({ eventId: "EV-01", eventName: "Dinner", tally, hostNotes: [] });
    expect(m.subject).toBe("[EV-01] Final headcount");
    const lines = m.body.split("\n");
    expect(lines).toContain("G001 | ATTENDING | 2");
    expect(lines).toContain("G002 | DECLINED | 0");
    expect(lines).toContain("G003 | ATTENDING | 1");
    expect(lines).toContain("G004 | NO_REPLY | 0");
    expect(m.body).toContain("Total headcount (including plus-ones): 3");
    expect(m.body).toContain("Not stated: 3");
    expect(m.body).not.toContain("approve"); // no link was passed
  });

  it("ESCALATION subject carries the guest id and the event id prefix", () => {
    const m = escalation({ eventId: "EV-01", eventName: "Dinner", guestId: "G004", guestName: "Asha", guestEmail: "a@x.com", reason: "silent" });
    expect(m.subject).toBe("[EV-01] ESCALATION [G004]");
    expect(m.body).toContain("NOT counted");
  });
});

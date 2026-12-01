import { describe, expect, it } from "vitest";
import { decisionLabel, reasonFor } from "../src/lib/logic/reason";
const g = (o: any) => ({ vip: false, reply_status: "no_reply", seat_status: "NO_REPLY", seats_given: 0, plus_ones: 0, waitlisted_plus_ones: 0, vip_extra_plus_ones: 0, reminders_sent: 0, clarify_sent: 0, ...o });
describe("one-line reasons on the report", () => {
  it("covers every decision", () => {
    expect(decisionLabel(g({ seat_status: "ATTENDING", seats_given: 2 }))).toBe("Seated"); expect(reasonFor(g({ vip: true, seat_status: "ATTENDING", seats_given: 2 }), true)).toMatch(/VIP, confirmed with 1 plus-one; two seats were reserved/);
    expect(reasonFor(g({ seat_status: "ATTENDING", seats_given: 2, waitlisted_plus_ones: 1, plus_ones: 2 }), true)).toMatch(/1 plus-one waitlisted/);
    expect(decisionLabel(g({ seat_status: "WAITLISTED" }))).toBe("Waitlisted");
    expect(reasonFor(g({ reply_status: "declined", seat_status: "DECLINED" }), true)).toMatch(/never emailed after that/);
    expect(reasonFor(g({ reply_status: "unclear", clarify_sent: 1 }), true)).toMatch(/after 1 clarifying email; counted as not coming/);
    expect(reasonFor(g({ reminders_sent: 2 }), true)).toMatch(/No reply after 2 reminders/);
    expect(reasonFor(g({ vip: true }), true)).toMatch(/VIP did not reply; not counted and the host was alerted/);
  });
});

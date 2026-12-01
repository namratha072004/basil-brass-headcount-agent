import { describe, expect, it } from "vitest";
import { countdown, nextMark, nowPct, timelineMarks } from "../src/lib/logic/timeline";
import { finalLabel, liveState } from "../src/lib/logic/guestState";
import { boardMetrics } from "../src/lib/logic/metrics";
import { GUEST_STATES } from "../src/design/tokens";

const T0 = new Date("2026-12-01T10:00:00Z");
describe("timeline follows each event's own gap and window (C4)", () => {
  it.each([[15, 45, [0, 15, 30, 45]], [20, 60, [0, 20, 40, 60]], [5, 10, [0, 5, 10]], [30, 30, [0, 30]], [40, 60, [0, 40, 60]]])("gap %i / window %i => marks at %j minutes", (gap, win, mins) => {
    const m = timelineMarks(T0, gap, win);
    expect(m.map((x) => x.minutes)).toEqual(mins);
    expect(m[0]!.pct).toBe(0); expect(m.at(-1)!.pct).toBe(100);
    expect(m.at(-1)!.at.getTime() - T0.getTime()).toBe(win * 60_000);
  });
  it("positions scale to the window and the now marker is clamped", () => {
    const m = timelineMarks(T0, 20, 60);
    expect(m.map((x) => Math.round(x.pct))).toEqual([0, 33, 67, 100]);
    expect(nowPct(T0, 60, new Date(T0.getTime() + 30 * 60_000))).toBe(50);
    expect(nowPct(T0, 60, new Date(T0.getTime() - 5000))).toBe(0);
    expect(nowPct(T0, 60, new Date(T0.getTime() + 999 * 60_000))).toBe(100);
  });
  it("next mark and countdown", () => {
    const m = timelineMarks(T0, 15, 45); const now = new Date(T0.getTime() + 16 * 60_000);
    expect(nextMark(m, now)!.key).toBe("reminder2");
    expect(countdown(m[2]!.at, now)).toBe("14 min 00 s");
    expect(nextMark(m, new Date(T0.getTime() + 46 * 60_000))).toBeNull();
  });
});
describe("one status vocabulary", () => {
  const base = { vip: false, seat_status: "NO_REPLY" as const, reminders_sent: 0, windowOpen: true, promoted: false };
  it("maps every state and keeps final labels case-exact", () => {
    expect(liveState({ ...base, reply_status: "no_reply" })).toBe("INVITED");
    expect(liveState({ ...base, reply_status: "no_reply", reminders_sent: 2 })).toBe("REMINDER_2_SENT");
    expect(liveState({ ...base, reply_status: "unclear" })).toBe("ON_HOLD");
    expect(liveState({ ...base, reply_status: "unclear", windowOpen: false })).toBe("UNCLEAR_NOT_ATTENDING");
    expect(liveState({ ...base, reply_status: "no_reply", vip: true, windowOpen: false })).toBe("VIP_SILENT");
    expect(liveState({ ...base, reply_status: "coming", seat_status: "WAITLISTED" })).toBe("WAITLISTED");
    expect(liveState({ ...base, reply_status: "coming", seat_status: "ATTENDING", promoted: true })).toBe("PROMOTED");
    expect(liveState({ ...base, reply_status: "opted_out" })).toBe("OPTED_OUT");
    const finals = new Set(Object.values(GUEST_STATES).map((s) => s.final));
    expect([...finals].sort()).toEqual(["ATTENDING", "DECLINED", "NO_REPLY", "WAITLISTED"]);
    expect(finalLabel("UNCLEAR_NOT_ATTENDING")).toBe("NO_REPLY"); // O8
    expect(finalLabel("OPTED_OUT")).toBe("DECLINED"); // O8
  });
});
describe("board metrics", () => {
  it("15 VIPs, capacity 50 => 30 reserved, 20 open", () => {
    const g = Array.from({ length: 15 }, () => ({ vip: true, reply_status: "no_reply", seat_status: "NO_REPLY", seats_given: 0 }));
    const m = boardMetrics(g, 50);
    expect([m.reserved, m.open, m.confirmed]).toEqual([30, 20, 0]);
    expect(m.seg.vip + m.seg.other + m.seg.open).toBe(50);
  });
  it("counts confirmed, waitlisted and funnel", () => {
    const g = [
      { vip: false, reply_status: "coming", seat_status: "ATTENDING", seats_given: 2 }, { vip: false, reply_status: "coming", seat_status: "WAITLISTED", seats_given: 0 },
      { vip: false, reply_status: "declined", seat_status: "DECLINED", seats_given: 0 }, { vip: false, reply_status: "unclear", seat_status: "NO_REPLY", seats_given: 0 }, { vip: false, reply_status: "no_reply", seat_status: "NO_REPLY", seats_given: 0 },
    ];
    const m = boardMetrics(g, 10);
    expect(m.confirmed).toBe(2); expect(m.waitlisted).toBe(1); expect(m.open).toBe(8);
    expect(m.funnel).toMatchObject({ invited: 5, replied: 4, coming: 1, declined: 1, onHold: 1, noReply: 1, waitlisted: 1 });
  });
});

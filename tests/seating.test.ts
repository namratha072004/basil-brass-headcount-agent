import { describe, expect, it } from "vitest";
import { allocateSeats } from "../src/lib/logic/seating";
import { buildTally } from "../src/lib/logic/tally";
import type { AllocGuest, Person } from "../src/lib/logic/types";

const T0 = new Date("2026-12-01T10:00:00Z").getTime();
let order = 0;
const mk = (id: string, o: Partial<AllocGuest> & { at?: number } = {}): AllocGuest => ({
  guestId: id,
  vip: false,
  replyStatus: "no_reply",
  plusOnes: 0,
  people: [],
  replyTime: o.replyStatus === "coming" && o.at !== undefined ? new Date(T0 + o.at * 60_000) : o.replyTime ?? null,
  order: order++,
  ...o,
});
const coming = (id: string, at: number, plus = 0, vip = false, people: Person[] = []) => mk(id, { replyStatus: "coming", at, plusOnes: plus, vip, people });
const res = (a: ReturnType<typeof allocateSeats>, id: string) => a.results.find((r) => r.guestId === id)!;

describe("seat allocator (D1 to D4)", () => {
  it("eval 31: 15 VIPs and capacity 50 => 30 seats reserved, 20 open", () => {
    const g = Array.from({ length: 15 }, (_, i) => mk(`V${i}`, { vip: true }));
    const a = allocateSeats(g, 50, false);
    expect(a.reservedForVips).toBe(30);
    expect(a.openSeats).toBe(20);
  });

  it("while open, a non-VIP cannot take reserved VIP seats even if VIPs have not replied", () => {
    const g = [mk("V1", { vip: true }), coming("A", 1, 0), coming("B", 2, 0), coming("C", 3, 0)];
    const a = allocateSeats(g, 4, false); // 2 reserved, 2 open
    expect(res(a, "A").seatStatus).toBe("ATTENDING");
    expect(res(a, "B").seatStatus).toBe("ATTENDING");
    expect(res(a, "C").seatStatus).toBe("WAITLISTED");
    expect(res(a, "C").seatsGiven).toBe(0);
  });

  it("eval 11: groups exactly equal to capacity => everyone seated", () => {
    const g = [coming("A", 1, 1), coming("B", 2, 2), coming("C", 3, 0)]; // 2 + 3 + 1 = 6
    const a = allocateSeats(g, 6, true);
    expect(a.results.map((r) => r.seatStatus)).toEqual(["ATTENDING", "ATTENDING", "ATTENDING"]);
    expect(a.seatsUsed).toBe(6);
  });

  it("eval 12: one over capacity => the last non-VIP by reply order is waitlisted", () => {
    const g = [coming("A", 1, 1), coming("B", 2, 2), coming("C", 3, 1)]; // wants 2 + 3 + 2 = 7
    const a = allocateSeats(g, 6, true);
    expect(res(a, "A")).toMatchObject({ seatStatus: "ATTENDING", seatsGiven: 2 });
    expect(res(a, "B")).toMatchObject({ seatStatus: "ATTENDING", seatsGiven: 3 });
    expect(res(a, "C")).toMatchObject({ seatStatus: "ATTENDING", seatsGiven: 1, waitlistedPlusOnes: 1 }); // D2 partial
    // and a strict case with no seat left at all
    const a2 = allocateSeats([coming("A", 1, 2), coming("B", 2, 0)], 3, true);
    expect(res(a2, "B")).toMatchObject({ seatStatus: "WAITLISTED", seatsGiven: 0 });
  });

  it("D2 / eval 18: one seat left, guest with one plus-one => guest seated, plus-one waitlisted, line G007 | ATTENDING | 1", () => {
    const g = [coming("G001", 1, 0), coming("G007", 2, 1)];
    const a = allocateSeats(g, 2, true);
    expect(res(a, "G007")).toMatchObject({ seatStatus: "ATTENDING", seatsGiven: 1, waitlistedPlusOnes: 1 });
    expect(buildTally(g, a.results).lines).toContain("G007 | ATTENDING | 1");
  });

  it("D2: whole group waitlisted when no seat is left (plus-ones counted as waitlisted)", () => {
    const a = allocateSeats([coming("A", 1, 0), coming("B", 2, 2)], 1, true);
    expect(res(a, "B")).toMatchObject({ seatStatus: "WAITLISTED", seatsGiven: 0, waitlistedPlusOnes: 2 });
  });

  it("evals 13 and 19: VIP replies last, venue full of non-VIPs => the VIP's reserved seats are honoured", () => {
    const g = [coming("A", 1, 0), coming("B", 2, 0), coming("C", 3, 0), coming("V", 99, 1, true)];
    const a = allocateSeats(g, 4, false); // 2 reserved for V, 2 open for A, B
    expect(res(a, "V")).toMatchObject({ seatStatus: "ATTENDING", seatsGiven: 2 });
    expect(res(a, "C").seatStatus).toBe("WAITLISTED");
    expect(a.seatsUsed).toBe(4);
  });

  it("D3 / evals 20, 32: VIP declined or brought no plus-one => seats released at close, waitlist promoted in reply order", () => {
    const g = [
      mk("V1", { vip: true, replyStatus: "declined" }),
      coming("V2", 5, 0, true), // brings nobody: 1 seat released
      coming("A", 1, 0),
      coming("B", 2, 1), // wants 2
      coming("C", 3, 0),
    ];
    const open = allocateSeats(g, 6, false); // 4 reserved, 2 open
    expect(res(open, "A").seatStatus).toBe("ATTENDING");
    expect(res(open, "B")).toMatchObject({ seatStatus: "ATTENDING", seatsGiven: 1, waitlistedPlusOnes: 1 });
    expect(res(open, "C").seatStatus).toBe("WAITLISTED");
    const closed = allocateSeats(g, 6, true); // released: V1's 2 seats + V2's spare 1 = pool of 5 - ... capacity 6 - V2's 1 = 5
    expect(res(closed, "B")).toMatchObject({ seatsGiven: 2, waitlistedPlusOnes: 0 }); // plus-one promoted first (earlier reply)
    expect(res(closed, "C")).toMatchObject({ seatStatus: "ATTENDING", seatsGiven: 1 });
    expect(closed.seatsUsed).toBe(5);
  });

  it("evals 14 and 22: silent VIP => not counted, NO_REPLY 0, seats released; eval 34: waitlisted guest promoted", () => {
    const g = [mk("V", { vip: true }), coming("A", 1, 0), coming("B", 2, 0)];
    const open = allocateSeats(g, 3, false); // 2 reserved, 1 open
    expect(res(open, "B").seatStatus).toBe("WAITLISTED");
    const closed = allocateSeats(g, 3, true);
    expect(res(closed, "V")).toMatchObject({ seatStatus: "NO_REPLY", seatsGiven: 0 });
    expect(res(closed, "B").seatStatus).toBe("ATTENDING");
    expect(buildTally(g, closed.results).total).toBe(2);
  });

  it("eval 21: VIP replies late but before close => seated and counted", () => {
    const g = [coming("A", 1, 0), coming("V", 40, 0, true)];
    const a = allocateSeats(g, 3, true);
    expect(res(a, "V")).toMatchObject({ seatStatus: "ATTENDING", seatsGiven: 1 });
  });

  it("eval 33 / D4: VIP names two plus-ones => VIP + ONE plus-one seated, the extra flagged to the host (not waitlisted)", () => {
    const g = [coming("V", 1, 2, true)];
    const a = allocateSeats(g, 4, true);
    expect(res(a, "V")).toMatchObject({ seatStatus: "ATTENDING", seatsGiven: 2, vipExtraPlusOnes: 1, waitlistedPlusOnes: 0 });
    expect(buildTally(g, a.results).vipExtraFlags).toEqual([{ guestId: "V", extra: 1 }]);
  });

  it("O8: unclear and no_reply show NO_REPLY; declined and opted_out show DECLINED; all 0 seats", () => {
    const g = [mk("a", { replyStatus: "unclear" }), mk("b", { replyStatus: "no_reply" }), mk("c", { replyStatus: "declined" }), mk("d", { replyStatus: "opted_out" })];
    const a = allocateSeats(g, 10, true);
    expect(a.results.map((r) => [r.seatStatus, r.seatsGiven])).toEqual([["NO_REPLY", 0], ["NO_REPLY", 0], ["DECLINED", 0], ["DECLINED", 0]]);
  });

  it("ties on reply time fall back to insertion order", () => {
    const a = allocateSeats([coming("X", 5, 0), coming("Y", 5, 0)], 1, true);
    expect(res(a, "X").seatStatus).toBe("ATTENDING");
    expect(res(a, "Y").seatStatus).toBe("WAITLISTED");
  });

  it("property: capacity is NEVER exceeded, closed or open (500 random events)", () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
    for (let n = 0; n < 500; n++) {
      const guests: AllocGuest[] = [];
      const count = 1 + Math.floor(rnd() * 30);
      const vipCount = Math.floor(rnd() * 5);
      for (let i = 0; i < count; i++) {
        const st = (["coming", "coming", "declined", "unclear", "no_reply", "opted_out"] as const)[Math.floor(rnd() * 6)]!;
        guests.push(mk(`P${n}-${i}`, { vip: i < vipCount, replyStatus: st, plusOnes: Math.floor(rnd() * 4), replyTime: st === "coming" ? new Date(T0 + Math.floor(rnd() * 100) * 60_000) : null }));
      }
      const cap = Math.max(vipCount * 2, Math.floor(rnd() * 40));
      for (const closed of [false, true]) {
        const a = allocateSeats(guests, cap, closed);
        expect(a.seatsUsed).toBeLessThanOrEqual(cap);
      }
    }
  });

  it("property: while the window is open, a new later reply never changes earlier guests' seats", () => {
    const base = [coming("A", 1, 1), coming("B", 2, 2), mk("V", { vip: true })];
    const before = allocateSeats(base, 6, false);
    const after = allocateSeats([...base, coming("C", 3, 3)], 6, false);
    for (const id of ["A", "B", "V"]) expect(res(after, id)).toEqual(res(before, id));
  });
});

describe("final tally", () => {
  it("evals 25 and 26: per-person diets, allergy counts, unstated diet counted as Not stated", () => {
    const people: Person[] = [{ diet: "jain", allergy: null }, { diet: "jain", allergy: "Peanuts" }];
    const g = [coming("G1", 1, 1, false, people), coming("G2", 2, 1, false, [{ diet: "veg", allergy: null }]), mk("G3", { replyStatus: "declined" }), mk("G4")];
    const a = allocateSeats(g, 10, true);
    const t = buildTally(g, a.results);
    expect(t.lines).toEqual(["G1 | ATTENDING | 2", "G2 | ATTENDING | 2", "G3 | DECLINED | 0", "G4 | NO_REPLY | 0"]);
    expect(t.total).toBe(4);
    expect(t.diets).toEqual({ veg: 1, non_veg: 0, jain: 2, not_stated: 1 }); // G2's plus-one: not stated, not guessed
    expect(t.allergies).toEqual([{ text: "peanuts", count: 1 }]);
  });

  it("a waitlisted plus-one's diet is not counted until seated", () => {
    const g = [coming("A", 1, 1, false, [{ diet: "veg", allergy: null }, { diet: "jain", allergy: "nuts" }])];
    const t = buildTally(g, allocateSeats(g, 1, true).results);
    expect(t.total).toBe(1);
    expect(t.diets.jain).toBe(0);
    expect(t.allergies).toEqual([]);
  });

  it("eval 23: nobody replied => every line NO_REPLY 0, total 0", () => {
    const g = [mk("G1"), mk("G2", { vip: true })];
    const t = buildTally(g, allocateSeats(g, 10, true).results);
    expect(t.lines).toEqual(["G1 | NO_REPLY | 0", "G2 | NO_REPLY | 0"]);
    expect(t.total).toBe(0);
  });
});

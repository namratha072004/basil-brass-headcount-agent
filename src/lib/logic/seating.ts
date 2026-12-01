// Seat Allocator: pure code, no AI. Owner decisions D1 to D4, case rules 6 and 7.
// The allocation is RECOMPUTED from the guest states each time (deterministic, order-stable), so a retry or
// a double tick cannot change the result.
import { VIP_SEATS_RESERVED, type SeatStatus } from "../config";
import type { AllocGuest, Allocation, SeatResult } from "./types";

function nonSeatStatus(g: AllocGuest): SeatStatus {
  // DECISION PENDING O8 lives in config.REPLY_STATUS_TO_LABEL; here: declined/opted_out => DECLINED, unclear/no_reply => NO_REPLY
  return g.replyStatus === "declined" || g.replyStatus === "opted_out" ? "DECLINED" : "NO_REPLY";
}

/**
 * closed=false (while the window is open): every VIP keeps TWO seats reserved (D1), even if empty.
 * closed=true (window close, D3): empty reserved VIP seats are released to the waitlist, in reply order.
 */
export function allocateSeats(guests: AllocGuest[], capacity: number, closed: boolean): Allocation {
  const vipCount = guests.filter((g) => g.vip).length;
  const reservedForVips = vipCount * VIP_SEATS_RESERVED;
  const results = new Map<string, SeatResult>();

  // 1) VIPs: seated from their own reserved pool, never waitlisted (D1). D4: VIP + ONE plus-one only.
  let vipSeatsUsed = 0;
  let extraSeats = 0; // seats the host granted above the two reserved
  for (const g of guests.filter((x) => x.vip)) {
    if (g.replyStatus === "coming") {
      const wanted = 1 + g.plusOnes;
      const seats = Math.min(wanted, VIP_SEATS_RESERVED + Math.max(0, g.extraAllowed ?? 0)); // D4, unless the host allowed more
      vipSeatsUsed += seats;
      extraSeats += Math.max(0, seats - VIP_SEATS_RESERVED);
      results.set(g.guestId, { guestId: g.guestId, seatStatus: "ATTENDING", seatsGiven: seats, waitlistedPlusOnes: 0, vipExtraPlusOnes: Math.max(0, wanted - seats) });
    } else {
      results.set(g.guestId, { guestId: g.guestId, seatStatus: nonSeatStatus(g), seatsGiven: 0, waitlistedPlusOnes: 0, vipExtraPlusOnes: 0 });
    }
  }

  // 2) Everyone else: first replied, first served within the open seats (D1, D2).
  const open = closed ? capacity - vipSeatsUsed : capacity - reservedForVips - extraSeats;
  let remaining = Math.max(0, open);
  const queue = guests
    .filter((g) => !g.vip && g.replyStatus === "coming")
    .sort((a, b) => (a.replyTime?.getTime() ?? Infinity) - (b.replyTime?.getTime() ?? Infinity) || a.order - b.order);
  for (const g of queue) {
    const wanted = 1 + g.plusOnes;
    const give = Math.min(wanted, remaining); // D2: guest first, extra plus-ones waitlisted
    remaining -= give;
    results.set(g.guestId, {
      guestId: g.guestId,
      seatStatus: give > 0 ? "ATTENDING" : "WAITLISTED",
      seatsGiven: give,
      // no seat at all: the whole group is waitlisted (guest + all plus-ones); partial: only the extra plus-ones
      waitlistedPlusOnes: give === 0 ? g.plusOnes : wanted - give,
      vipExtraPlusOnes: 0,
    });
  }
  for (const g of guests) {
    if (!results.has(g.guestId)) results.set(g.guestId, { guestId: g.guestId, seatStatus: nonSeatStatus(g), seatsGiven: 0, waitlistedPlusOnes: 0, vipExtraPlusOnes: 0 });
  }

  const list = guests.map((g) => results.get(g.guestId)!);
  const seatsUsed = list.reduce((n, r) => n + r.seatsGiven, 0);
  // Fail loudly: the venue can NEVER hold more than its capacity (case rule 6).
  if (seatsUsed > capacity) throw new Error(`Seat allocator invariant broken: ${seatsUsed} seats given but capacity is ${capacity}`);
  return { results: list, reservedForVips, openSeats: Math.max(0, capacity - reservedForVips), seatsUsed };
}

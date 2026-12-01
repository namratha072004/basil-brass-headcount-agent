import type { SeatStatus } from "../config";

export type ReplyStatus = "coming" | "declined" | "unclear" | "opted_out" | "no_reply";
export type Diet = "veg" | "non_veg" | "jain" | "not_stated";

/** One person's diet (guest first, then each plus-one). O10: never guess; not_stated is a real value. */
export interface Person {
  diet: Diet;
  allergy: string | null;
}

export interface AllocGuest {
  guestId: string;
  vip: boolean;
  replyStatus: ReplyStatus;
  /** VIP only: extra seats (beyond the two reserved) the HOST has allowed for this VIP's plus-ones. Default 0 (D4). */
  extraAllowed?: number;
  /** plus-ones the guest asked to bring (0 when none or not stated) */
  plusOnes: number;
  /** diets: index 0 is the guest, then plus-ones in order; may be shorter than 1 + plusOnes */
  people: Person[];
  /** time of the first reply that made the guest clearly attending (O6) */
  replyTime: Date | null;
  /** stable tie-break for identical reply times (insertion order) */
  order: number;
}

export interface SeatResult {
  guestId: string;
  seatStatus: SeatStatus;
  seatsGiven: number;
  waitlistedPlusOnes: number;
  /** D4: VIP plus-ones beyond the one that is seated: host's call, neither seated nor waitlisted */
  vipExtraPlusOnes: number;
}

export interface Allocation {
  results: SeatResult[];
  reservedForVips: number;
  openSeats: number;
  seatsUsed: number;
}

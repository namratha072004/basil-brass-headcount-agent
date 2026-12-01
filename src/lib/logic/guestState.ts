// One status vocabulary for the board (Prompt 2 O3). The LIVE state is rich; the FINAL label is the case's four only.
import type { GuestState } from "../../design/tokens";
import { GUEST_STATES } from "../../design/tokens";

export interface StateInput {
  vip: boolean; reply_status: "coming" | "declined" | "unclear" | "opted_out" | "no_reply"; seat_status: "ATTENDING" | "DECLINED" | "WAITLISTED" | "NO_REPLY";
  reminders_sent: number; windowOpen: boolean; promoted: boolean;
}

export function liveState(g: StateInput): GuestState {
  if (g.reply_status === "declined") return "DECLINED";
  if (g.reply_status === "opted_out") return "OPTED_OUT";
  if (g.reply_status === "coming") return g.seat_status === "WAITLISTED" ? "WAITLISTED" : g.promoted ? "PROMOTED" : "COMING";
  if (g.reply_status === "unclear") return g.windowOpen ? "ON_HOLD" : "UNCLEAR_NOT_ATTENDING";
  if (!g.windowOpen) return g.vip ? "VIP_SILENT" : "NO_REPLY";
  return g.reminders_sent >= 2 ? "REMINDER_2_SENT" : g.reminders_sent === 1 ? "REMINDER_1_SENT" : "INVITED";
}
/** The case-exact label for the Final list; kept separate from the live state so the list never drifts. */
export const finalLabel = (s: GuestState) => GUEST_STATES[s].final;

/** One plain sentence explaining the seat decision (Prompt 2 S6). */
export function seatReason(g: { vip: boolean; reply_status: string; seat_status: string; seats_given: number; waitlisted_plus_ones: number; vip_extra_plus_ones: number }, closed: boolean): string {
  if (g.reply_status === "declined") return "No seat: the guest declined.";
  if (g.reply_status === "opted_out") return "No seat: the guest asked not to be contacted.";
  if (g.reply_status === "unclear") return closed ? "No seat: the answer stayed unclear after one clarifying email, so the guest counts as not attending." : "On hold: one clarifying email was sent and we are waiting for a clear answer.";
  if (g.reply_status === "no_reply") return closed ? (g.vip ? "No seat: this VIP did not reply before the window closed. Not counted; the reserved seats were released. Your call." : "No seat: no reply before the window closed.") : "No reply yet.";
  if (g.seat_status === "WAITLISTED") return "Waitlisted: the venue is full. The guest was told, and moves up if a seat is released.";
  if (g.waitlisted_plus_ones > 0) return `Plus-one${g.waitlisted_plus_ones > 1 ? "s" : ""} waitlisted: only ${g.seats_given} seat${g.seats_given === 1 ? "" : "s"} left. The guest has a confirmed seat.`;
  if (g.vip_extra_plus_ones > 0) return "Seat reserved: VIP priority. The VIP and one plus-one are seated; the extra plus-one is your call.";
  return g.vip ? "Seat reserved: VIP priority." : "Seat confirmed: the venue had room when this guest replied.";
}

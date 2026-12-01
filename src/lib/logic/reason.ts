// One plain sentence per guest explaining the decision that is on the report. Pure; no AI.
export interface ReasonGuest { vip: boolean; reply_status: string; seat_status: string; seats_given: number; plus_ones: number; waitlisted_plus_ones: number; vip_extra_plus_ones: number; reminders_sent: number; clarify_sent: number; host_extra_allowed?: number }

export function decisionLabel(g: ReasonGuest): "Seated" | "Not coming" | "Waitlisted" | "Never replied" | "Unclear" {
  if (g.seat_status === "ATTENDING") return "Seated";
  if (g.seat_status === "WAITLISTED") return "Waitlisted";
  if (g.reply_status === "declined" || g.reply_status === "opted_out") return "Not coming";
  if (g.reply_status === "unclear") return "Unclear";
  return "Never replied";
}

export function reasonFor(g: ReasonGuest, closed: boolean): string {
  switch (decisionLabel(g)) {
    case "Seated": {
      const plus = g.seats_given - 1;
      const base = g.vip ? `VIP, confirmed${plus > 0 ? ` with ${plus} plus-one${plus > 1 ? "s" : ""}` : " alone"}; two seats were reserved` : `Confirmed${plus > 0 ? ` with ${plus} plus-one${plus > 1 ? "s" : ""}` : " alone"}; seated in reply order`;
      const extra = g.vip_extra_plus_ones > 0 ? `; ${g.vip_extra_plus_ones} more guest${g.vip_extra_plus_ones > 1 ? "s" : ""} asked for, host decides` : (g.host_extra_allowed ?? 0) > 0 ? `; host allowed ${g.host_extra_allowed} extra` : "";
      const part = g.waitlisted_plus_ones > 0 ? `; ${g.waitlisted_plus_ones} plus-one${g.waitlisted_plus_ones > 1 ? "s" : ""} waitlisted (venue full)` : "";
      return base + extra + part + ".";
    }
    case "Waitlisted": return `Said yes but the venue was full when they replied, so the whole group is on the waitlist${g.plus_ones ? ` (${g.plus_ones} plus-one${g.plus_ones > 1 ? "s" : ""})` : ""}.`;
    case "Not coming": return g.reply_status === "opted_out" ? "Asked not to be emailed again; never emailed after that." : "Declined; never emailed after that.";
    case "Unclear": return !closed ? `Reply unclear so far (${g.clarify_sent} clarifying email sent); counted as not coming only if it stays unclear.` : `Reply stayed unclear after ${g.clarify_sent} clarifying email${g.clarify_sent === 1 ? "" : "s"}; counted as not coming.`;
    default: return g.vip ? `VIP did not reply${closed ? "; not counted and the host was alerted, their reserved seats were released" : " yet; two seats are still held"}.` : closed ? `No reply after ${g.reminders_sent} reminder${g.reminders_sent === 1 ? "" : "s"}; counted as not coming.` : `No reply yet (${g.reminders_sent} reminder${g.reminders_sent === 1 ? "" : "s"} sent so far).`;
  }
}

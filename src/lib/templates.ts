// ALL email texts live in this ONE file (O5). Fixed templates: an LLM never writes an email.
// Every subject starts with [EV-xx] (case rule 12). Wording is the owner's to refine later.
import type { Tally } from "./logic/tally";

export interface Mail {
  subject: string;
  body: string;
}

export const subjectFor = (eventId: string, rest: string) => `[${eventId}] ${rest}`;
/** Guest emails carry a short per-event reference after the [EV-xx] tag, so a reply always routes to exactly the right event even when the same file is uploaded twice. */
export const withRef = (subject: string, ref?: string | null) => (ref ? `${subject} (ref ${ref})` : subject);

export function finalHeadcount(p: {
  eventId: string;
  eventName: string;
  tally: Tally;
  hostNotes: string[];
  dashboardUrl?: string;
  approvalUrl?: string;
}): Mail {
  const t = p.tally;
  const body = [
    `Final headcount for ${p.eventName} (${p.eventId})`,
    "",
    ...t.lines,
    "",
    `Total headcount (including plus-ones): ${t.total}`,
    "",
    "Dietary requirements (people with a seat):",
    `Veg: ${t.diets.veg}`,
    `Non-veg: ${t.diets.non_veg}`,
    `Jain: ${t.diets.jain}`,
    `Not stated: ${t.diets.not_stated}`,
    ...t.allergies.map((a) => `Allergy (${a.text}): ${a.count}`),
    ...(p.hostNotes.length ? ["", "Notes for you (the host):", ...p.hostNotes.map((n) => `- ${n}`)] : []),
    ...(p.dashboardUrl ? ["", `Dashboard: ${p.dashboardUrl}`] : []),
    ...(p.approvalUrl ? [`Review and approve (single-use link): ${p.approvalUrl}`, "Nothing goes to the caterer until you approve."] : []),
  ].join("\n");
  return { subject: subjectFor(p.eventId, "Final headcount"), body };
}

export function escalation(p: { eventId: string; eventName: string; guestId: string; guestName: string; guestEmail: string; reason: "silent" | "unclear"; dashboardUrl?: string }): Mail {
  const why = p.reason === "silent" ? "has not replied" : "replied, but the answer was still unclear after one clarifying email";
  const body = [
    `VIP ${p.guestName || p.guestId} (${p.guestId}, ${p.guestEmail}) ${why} and the RSVP window for ${p.eventName} has now closed.`,
    "",
    "They are NOT counted in the headcount, and their reserved seats were released to the waitlist. This is your call: contact them yourself if you want to keep a seat for them.",
    ...(p.dashboardUrl ? ["", `Dashboard: ${p.dashboardUrl}`] : []),
  ].join("\n");
  return { subject: subjectFor(p.eventId, `ESCALATION [${p.guestId}]`), body };
}

// ---------------- guest emails ----------------
const hi = (name: string) => (name?.trim() ? `Hello ${name.trim().split(/\s+/)[0]},` : "Hello,");
const REPLY_LINE = "Just reply to this email in your own words.";

export function invite(p: { eventId: string; eventName: string; guestName: string }): Mail {
  return {
    subject: subjectFor(p.eventId, `You are invited: ${p.eventName}`),
    body: [
      hi(p.guestName), "",
      `You are invited to ${p.eventName}. Please tell us:`,
      "1. Are you coming?",
      "2. Are you bringing anyone? If so, how many?",
      "3. For you and for each person you bring: Veg, Non-veg or Jain? Also tell us about any allergy.",
      "", REPLY_LINE,
    ].join("\n"),
  };
}
export function reminder(p: { eventId: string; eventName: string; guestName: string; n: number }): Mail {
  return {
    subject: subjectFor(p.eventId, `Reminder${p.n > 1 ? " (2)" : ""}: please RSVP for ${p.eventName}`),
    body: [hi(p.guestName), "", `We have not heard from you yet about ${p.eventName}. Are you coming, are you bringing anyone, and any dietary needs (Veg, Non-veg, Jain, allergy)?`, "", REPLY_LINE].join("\n"),
  };
}
export function clarify(p: { eventId: string; eventName: string; guestName: string }): Mail {
  return {
    subject: subjectFor(p.eventId, `Quick question about ${p.eventName}`),
    body: [hi(p.guestName), "", "Thank you for your reply, but we could not tell from it whether you are coming. Could you answer yes or no? If yes, tell us how many people you are bringing and any dietary needs (Veg, Non-veg, Jain, allergy).", "", "If we do not hear back we will have to count you as not attending."].join("\n"),
  };
}
const plusWord = (n: number) => (n === 1 ? "Your plus-one is" : `Your ${n} plus-ones are`);
export function seatConfirmed(p: { eventId: string; eventName: string; guestName: string; seats: number; vipExtra: number }): Mail {
  const who = p.seats === 1 ? "Your seat is confirmed." : `Your seat and ${p.seats - 1} guest seat${p.seats - 1 > 1 ? "s are" : " is"} confirmed.`;
  const extra = p.vipExtra > 0 ? ` The host will get in touch with you about the additional guest${p.vipExtra > 1 ? "s" : ""}.` : "";
  return { subject: subjectFor(p.eventId, `Seat confirmed for ${p.eventName}`), body: [hi(p.guestName), "", who + extra, "", "We look forward to seeing you."].join("\n") };
}
export function waitlistPartial(p: { eventId: string; eventName: string; guestName: string; waitlisted: number }): Mail {
  return { subject: subjectFor(p.eventId, `Waitlist update for ${p.eventName}`), body: [hi(p.guestName), "", `Your seat is confirmed. ${plusWord(p.waitlisted)} on the waitlist.`, "We will write to you if a seat opens up."].join("\n") };
}
export function waitlisted(p: { eventId: string; eventName: string; guestName: string }): Mail {
  return { subject: subjectFor(p.eventId, `You are on the waitlist for ${p.eventName}`), body: [hi(p.guestName), "", "The venue is full, so you are on the waitlist. We will write to you if a seat opens up."].join("\n") };
}
export function movedUp(p: { eventId: string; eventName: string; guestName: string; onlyPlusOnes: boolean; seats: number }): Mail {
  const line = p.onlyPlusOnes ? "Good news: your plus-one now has a seat." : "Good news: you have moved from the waitlist to attending.";
  return { subject: subjectFor(p.eventId, `Good news for ${p.eventName}`), body: [hi(p.guestName), "", line, `Total seats for you: ${p.seats}.`].join("\n") };
}

// ---------------- host and caterer emails ----------------
export function validationError(p: { eventId: string; errors: string[]; warnings: string[] }): Mail {
  return {
    subject: subjectFor(p.eventId, "Problem with your uploaded file: nothing was sent"),
    body: ["Your file could not be used, so NOTHING was sent to any guest. Please fix these problems and upload it again:", "", ...p.errors.map((e) => `- ${e}`), ...(p.warnings.length ? ["", "Also note:", ...p.warnings.map((w) => `- ${w}`)] : [])].join("\n"),
  };
}
export function hostNotice(p: { eventId: string; eventName: string; text: string; dashboardUrl?: string }): Mail {
  return { subject: subjectFor(p.eventId, "Needs your review"), body: [`${p.text}`, ...(p.dashboardUrl ? ["", `Dashboard: ${p.dashboardUrl}`] : [])].join("\n") };
}
/** Host call: a VIP asked to bring more than one plus-one. Tells the host what happened and what they can do. */
export function vipExtraDecision(p: { eventId: string; eventName: string; guestId: string; guestName: string; extra: number; seated: number; dashboardUrl: string }): Mail {
  const n = p.extra;
  return { subject: subjectFor(p.eventId, `HOST DECISION [${p.guestId}] ${n} extra guest${n > 1 ? "s" : ""}`), body: [
    `${p.guestName} (${p.guestId}), a VIP, asked to bring ${n} more guest${n > 1 ? "s" : ""} than the one plus-one the case allows.`,
    `We have seated ${p.guestName} and one plus-one (${p.seated} seats). The ${n} extra guest${n > 1 ? "s are" : " is"} NOT in the headcount yet.`,
    "", "What you can do:",
    `1. Allow the extra guest${n > 1 ? "s" : ""}: open the Host alerts tab and press "Allow ${n} extra". The headcount goes up and the seats come out of the open seats (only if the venue has room).`,
    "2. Keep VIP + one plus-one: do nothing, or press \"Keep VIP + 1\". Then get in touch with the guest yourself.", "",
    `Host alerts: ${p.dashboardUrl}`].join("\n") };
}
/** D9: the caterer gets the total headcount ONLY. No names, no dietary detail. */
export function caterer(p: { eventId: string; eventName: string; total: number }): Mail {
  return { subject: subjectFor(p.eventId, "Headcount"), body: `Headcount for ${p.eventName}: ${p.total}` };
}

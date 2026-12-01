// ALL email texts live in this ONE file (O5). Fixed templates: an LLM never writes an email.
// Every subject starts with [EV-xx] (case rule 12). Wording is the owner's to refine later.
import type { Tally } from "./logic/tally";

export interface Mail {
  subject: string;
  body: string;
}

export const subjectFor = (eventId: string, rest: string) => `[${eventId}] ${rest}`;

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

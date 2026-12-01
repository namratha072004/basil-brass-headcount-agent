// Window close: release seats (D3), promotions, escalations (O3), Final headcount, approval token.
import { createHash, randomBytes } from "node:crypto";
import { APPROVAL } from "../config";
import type { Sql } from "../db/sql";
import { buildTally } from "../logic/tally";
import * as T from "../templates";
import { audit } from "./audit";
import { queueMail } from "./outbox";
import { applyAllocation, getEvent, loadGuests, toAlloc } from "./state";

export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");
export const baseUrl = () => (process.env.APP_BASE_URL || "http://localhost:3000").replace(/\/$/, "");

/** DECISION PENDING O3: the ONE place escalations are sent. Currently called at window close. */
export async function sendEscalations(sql: Sql, eventPk: string): Promise<string[]> {
  const ev = (await getEvent(sql, eventPk))!;
  const rows = await loadGuests(sql, eventPk);
  const sent: string[] = [];
  for (const g of rows.filter((r) => r.vip && r.seat_status === "NO_REPLY")) {
    await sql.query("insert into escalations (event_pk, guest_pk) values ($1,$2) on conflict do nothing", [eventPk, g.id]);
    const mail = T.escalation({ eventId: ev.event_id, eventName: ev.event_name, guestId: g.guest_id, guestName: g.name, guestEmail: g.email, reason: g.reply_status === "unclear" ? "unclear" : "silent", dashboardUrl: `${baseUrl()}/e/${ev.dashboard_token}` });
    await queueMail(sql, { eventPk, guestPk: null, keySuffix: g.guest_id, kind: "escalation", to: ev.host_email, subject: mail.subject, body: mail.body, dryRun: ev.email_mode === "dry_run" });
    sent.push(g.guest_id);
  }
  return sent;
}

/** Close the event once. Idempotent: a second call finds status != running and returns false. */
export async function closeEvent(sql: Sql, eventPk: string, realNow: Date): Promise<boolean> {
  return sql.tx(async (tx) => {
    const [lock] = await tx.query<any>("select status from events where id = $1 for update", [eventPk]);
    if (!lock || lock.status !== "running") return false;
    const ev = (await getEvent(tx, eventPk))!;
    await tx.query("update scheduled_actions set done = true, done_at = now() where event_pk = $1 and type = 'reminder' and not done", [eventPk]);

    await applyAllocation(tx, ev, true); // D3: release empty reserved VIP seats; promotions get moved-up emails
    const escalated = await sendEscalations(tx, eventPk); // host hears straight away, separate email, BEFORE the final list

    const rows = await loadGuests(tx, eventPk);
    const alloc = toAlloc(rows);
    const seats = rows.map((r) => ({ guestId: r.guest_id, seatStatus: r.seat_status, seatsGiven: r.seats_given, waitlistedPlusOnes: r.waitlisted_plus_ones, vipExtraPlusOnes: r.vip_extra_plus_ones }));
    const tally = buildTally(alloc, seats);

    const notes: string[] = [];
    for (const f of tally.vipExtraFlags) notes.push(`${f.guestId} is a VIP who named ${f.extra} more plus-one(s) than the one seat we hold. Only the VIP and one plus-one are counted. The extra guest(s) are your call.`);
    for (const id of escalated) notes.push(`${id} is a VIP with no clear answer: not counted (see the separate ESCALATION email).`);
    const open = await tx.query<any>("select q.reason, count(*)::int as n, string_agg(distinct g.guest_id, ', ') as who from host_review_queue q left join guests g on g.id = q.guest_pk where q.event_pk = $1 and q.status = 'open' group by q.reason", [eventPk]);
    for (const o of open) notes.push(`${o.n} item(s) need your review: ${o.reason}${o.who ? ` (${o.who})` : ""}. Details are on the Host alerts tab.`);
    // An allergy given for a person who has no seat is not in the counts above: say so instead of dropping it.
    for (const r of rows) {
      const unseated = ((r.people ?? []) as any[]).slice(r.seats_given).filter((x) => x?.allergy).map((x) => x.allergy);
      if (r.reply_status === "coming" && unseated.length) notes.push(`${r.guest_id}: an allergy or requirement (${unseated.join(", ")}) was given for a person who has no seat, so it is not in the counts. Check with the guest.`);
    }
    const wait = rows.filter((r) => r.seat_status === "WAITLISTED").length;
    if (wait) notes.push(`${wait} guest(s) remain waitlisted.`);

    // single-use approval token (O1): only its SHA-256 hash is stored
    const token = randomBytes(APPROVAL.tokenBytes).toString("base64url");
    await tx.query("insert into approvals (event_pk, token_hash) values ($1,$2) on conflict (event_pk) do nothing", [eventPk, hashToken(token)]);
    const mail = T.finalHeadcount({ eventId: ev.event_id, eventName: ev.event_name, tally, hostNotes: notes, dashboardUrl: `${baseUrl()}/e/${ev.dashboard_token}`, approvalUrl: `${baseUrl()}/e/${ev.dashboard_token}/approve?t=${token}` });
    await queueMail(tx, { eventPk, guestPk: null, kind: "final_headcount", to: ev.host_email, subject: mail.subject, body: mail.body, dryRun: ev.email_mode === "dry_run" });

    await tx.query("update events set status = 'closed', closed_at = $2 where id = $1", [eventPk, realNow]);
    await tx.query("update scheduled_actions set done = true, done_at = now() where event_pk = $1 and type = 'window_close'", [eventPk]);
    await audit(tx, eventPk, "info", "window_closed", `Window closed. Total headcount ${tally.total}. Escalations: ${escalated.join(", ") || "none"}.`);
    return true;
  });
}

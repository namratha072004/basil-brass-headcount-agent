import { randomBytes } from "node:crypto";
// Review Gate -> Caterer (owner decision D9, docs/decisions/0006 and 0007).
// The caterer is emailed ONLY after the host approves, ONCE, with the TOTAL headcount only.
import { timingSafeEqual } from "node:crypto";
import { APPROVAL } from "../config";
import type { Sql } from "../db/sql";
import { dryRunAdapter, type EmailAdapter } from "../email/adapter";
import { isEmail } from "../intake/validate";
import * as T from "../templates";
import { audit } from "./audit";
import { hashToken } from "./close";
import { flushOutbox, queueMail } from "./outbox";

export type ApproveStatus = "sent" | "already" | "invalid_token" | "not_ready" | "held" | "needs_ack" | "bad_caterer_email";
export interface ApproveResult { status: ApproveStatus; total?: number; to?: string }

const eq = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export async function approvalContext(sql: Sql, dashboardToken: string, approvalToken: string | null) {
  const [ev] = await sql.query<any>("select * from events where dashboard_token = $1", [dashboardToken]);
  if (!ev) return null;
  const [ap] = await sql.query<any>("select * from approvals where event_pk = $1", [ev.id]);
  const tokenOk = !!(ap && approvalToken && eq(hashToken(approvalToken), ap.token_hash));
  const [{ total }] = await sql.query<any>("select coalesce(sum(seats_given),0)::int as total from guests where event_pk = $1", [ev.id]);
  const open = await sql.query<any>("select g.guest_id, c.name from escalations e join guests g on g.id = e.guest_pk join guest_contacts c on c.guest_pk = g.id where e.event_pk = $1 and e.resolved_at is null order by g.position", [ev.id]);
  return { ev, ap, tokenOk, total: total as number, openEscalations: open as { guest_id: string; name: string }[] };
}

export async function approveHeadcount(
  sql: Sql, dashboardToken: string, approvalToken: string,
  o: { ackEscalations: boolean; catererEmail?: string; now: Date; live?: () => Promise<EmailAdapter> },
): Promise<ApproveResult> {
  const res = await sql.tx<ApproveResult>(async (tx) => {
    const [ev0] = await tx.query<any>("select id from events where dashboard_token = $1", [dashboardToken]);
    if (!ev0) return { status: "invalid_token" };
    await tx.query("select id from events where id = $1 for update", [ev0.id]); // serialises double clicks
    const c = await approvalContext(tx, dashboardToken, approvalToken);
    if (!c || !c.ap || !c.tokenOk) return { status: "invalid_token" };
    if (c.ap.approved_at) return { status: "already", total: c.ap.total_sent }; // approving twice sends once
    if (c.ev.status !== "closed") return { status: "not_ready" };
    if (c.ap.held) return { status: "held" };
    if (APPROVAL.requireEscalationAck && c.openEscalations.length > 0 && !o.ackEscalations) return { status: "needs_ack" };
    const to = (c.ev.caterer_email ?? o.catererEmail ?? "").trim();
    if (!isEmail(to)) return { status: "bad_caterer_email" };
    await tx.query("update approvals set approved_at = $2, caterer_email = $3, ack_escalations = $4, total_sent = $5 where event_pk = $1", [c.ev.id, o.now, to, o.ackEscalations, c.total]);
    await tx.query("update events set status = 'approved' where id = $1", [c.ev.id]);
    const mail = T.caterer({ eventId: c.ev.event_id, eventName: c.ev.event_name, total: c.total });
    await queueMail(tx, { eventPk: c.ev.id, guestPk: null, kind: "caterer", keySuffix: "caterer", to, subject: mail.subject, body: mail.body, dryRun: c.ev.email_mode === "dry_run" });
    await audit(tx, c.ev.id, "info", "approved", `Host approved; caterer email queued with total ${c.total}.`);
    return { status: "sent", total: c.total, to };
  });
  if (res.status === "sent") {
    const [ev] = await sql.query<any>("select id from events where dashboard_token = $1", [dashboardToken]);
    await flushOutbox(sql, { dry_run: dryRunAdapter, live: o.live }, 50);
    await sql.query("update approvals set caterer_sent_at = now() where event_pk = $1 and exists (select 1 from outbox where event_pk = $1 and kind = 'caterer' and status = 'sent')", [ev.id]);
  }
  return res;
}

export async function setHold(sql: Sql, eventPk: string, held: boolean, note?: string) {
  const r = await sql.query("update approvals set held = $2, hold_note = $3 where event_pk = $1 and approved_at is null returning id", [eventPk, held, note ?? null]);
  await audit(sql, eventPk, "info", held ? "hold" : "release", note ?? "");
  return r.length > 0;
}

/**
 * The dashboard's Approve button (works in live mode too, where the emailed link is not kept after sending).
 * Mints a fresh single-use approval token for a closed, not-yet-approved event and returns it; any older link stops working.
 * The approve page still enforces: hold, the VIP-escalation acknowledgement, a valid caterer address, and ONE caterer email.
 */
export async function issueApprovalToken(sql: Sql, dashboardToken: string): Promise<string | null> {
  const [ev] = await sql.query<any>("select id, status from events where dashboard_token = $1", [dashboardToken]);
  if (!ev || ev.status !== "closed") return null;
  const token = randomBytes(24).toString("base64url");
  const r = await sql.query("update approvals set token_hash = $2 where event_pk = $1 and approved_at is null returning id", [ev.id, hashToken(token)]);
  return r.length ? token : null;
}

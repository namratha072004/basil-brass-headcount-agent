// Email Sender core: ONE place that queues and sends. Idempotent (unique key) and suppression-checked.
import type { Sql } from "../db/sql";
import type { EmailAdapter } from "../email/adapter";
import { RETRY_CAPS } from "../config";
import { BLOCK_REASON, BLOCK_REASON_EMPTY, allowlist, isAllowed } from "../email/allowlist";
import { audit } from "./audit";

export type MailKind =
  | "invite" | "reminder" | "clarify" | "waitlist" | "waitlist_partial" | "seat_confirmed" | "moved_up" // to guests
  | "final_headcount" | "escalation" | "validation_error" | "host_notice" | "host_decision" // to the host
  | "caterer"; // to the caterer, only after approval
export const GUEST_KINDS: MailKind[] = ["invite", "reminder", "clarify", "waitlist", "waitlist_partial", "seat_confirmed", "moved_up"];

export interface QueueArgs {
  eventPk: string | null;
  guestPk: string | null;
  kind: MailKind;
  sequence?: number;
  to: string;
  subject: string;
  body: string;
  dryRun: boolean;
  /** extra uniqueness for mails without a guest/event */
  keySuffix?: string;
}

/** Returns true if newly queued, false if it was already there (double tick / retry) or suppressed. */
export async function queueMail(sql: Sql, a: QueueArgs): Promise<boolean> {
  const seq = a.sequence ?? 1;
  const key = `${a.eventPk ?? "none"}:${a.guestPk ?? a.keySuffix ?? "host"}:${a.kind}:${seq}`;
  // Case rule 4: never email a guest who declined or asked to be left alone. Checked here AND again at send time.
  if (a.guestPk && GUEST_KINDS.includes(a.kind) && (await isSuppressed(sql, a.eventPk, a.guestPk))) {
    await audit(sql, a.eventPk, "info", "mail_suppressed", `Not queued: ${a.kind} to a guest on the do-not-contact list.`, { guestPk: a.guestPk });
    return false;
  }
  const r = await sql.query(
    `insert into outbox (event_pk, guest_pk, kind, sequence, to_address, subject, body, dry_run, idempotency_key)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9) on conflict (idempotency_key) do nothing returning id`,
    [a.eventPk, a.guestPk, a.kind, seq, a.to, a.subject, a.body, a.dryRun, key],
  );
  return r.length > 0;
}

async function isSuppressed(sql: Sql, eventPk: string | null, guestPk: string): Promise<boolean> {
  const r = await sql.query("select 1 from do_not_contact where guest_pk = $1", [guestPk]);
  return r.length > 0;
}

export interface FlushResult {
  sent: number;
  suppressed: number;
  failed: number;
  blocked: number;
}

export async function flushOutbox(sql: Sql, adapters: { dry_run: EmailAdapter; live?: () => Promise<EmailAdapter> }, limit: number, budgetMs?: number): Promise<FlushResult> {
  const started = Date.now();
  const out: FlushResult = { sent: 0, suppressed: 0, failed: 0, blocked: 0 };
  const allow = allowlist();
  // dry_run rows are never really sent, so two set-based statements replace one round trip per row.
  // The do-not-contact check still runs first (case rule 4).
  const gk = GUEST_KINDS.map((k) => `'${k}'`).join(",");
  const sup = await sql.query(`update outbox set status = 'suppressed', error = 'guest is on the do-not-contact list' where status = 'queued' and dry_run and guest_pk is not null and kind in (${gk}) and exists (select 1 from do_not_contact d where d.guest_pk = outbox.guest_pk) returning id`);
  out.suppressed += sup.length;
  const sentDry = await sql.query("update outbox set status = 'sent', sent_at = now(), error = null where status = 'queued' and dry_run returning id");
  out.sent += sentDry.length;
  const rows = await sql.query<any>("select * from outbox where status = 'queued' and not dry_run order by created_at, id limit $1", [limit]);
  for (const row of rows) {
    if (budgetMs && Date.now() - started > budgetMs) break; // out of time: the rest stays queued and the next tick sends it
    // claim the row so two overlapping ticks cannot both send it
    const claimed = await sql.query(
      "update outbox set claimed_at = now(), attempts = attempts + 1 where id = $1 and status = 'queued' and (claimed_at is null or claimed_at < now() - interval '2 minutes') returning attempts",
      [row.id],
    );
    if (!claimed.length) continue;
    const attempts = (claimed[0]?.attempts ?? 1) as number;

    if (row.guest_pk && GUEST_KINDS.includes(row.kind) && (await isSuppressed(sql, row.event_pk, row.guest_pk))) {
      await sql.query("update outbox set status = 'suppressed', error = 'guest is on the do-not-contact list' where id = $1", [row.id]);
      await audit(sql, row.event_pk, "info", "mail_suppressed", `Suppressed at send time: ${row.kind}.`, { outboxId: row.id });
      out.suppressed++;
      continue;
    }
    // Allowlist: in live mode a real send to an address that is not on the list is BLOCKED, recorded, and shown to the host.
    if (!row.dry_run && !isAllowed(row.to_address, allow)) {
      const why = allow.empty ? BLOCK_REASON_EMPTY : BLOCK_REASON;
      await sql.query("update outbox set status = 'blocked', error = $2 where id = $1", [row.id, why]);
      await audit(sql, row.event_pk, "warn", "mail_blocked", `${row.kind} was blocked: ${why}`, { outboxId: row.id });
      if (row.event_pk) {
        const open = await sql.query("select 1 from host_review_queue where event_pk = $1 and reason = 'email blocked' and status = 'open' limit 1", [row.event_pk]);
        if (!open.length) await sql.query("insert into host_review_queue (event_pk, guest_pk, reason, detail) values ($1,$2,'email blocked',$3)", [row.event_pk, row.guest_pk, `${why} Blocked emails are listed as BLOCKED in the Emails tab.`]);
      }
      out.blocked++;
      continue;
    }
    let adapter: EmailAdapter;
    try {
      if (row.dry_run) adapter = adapters.dry_run;
      else if (adapters.live) adapter = await adapters.live();
      else throw new Error("live email adapter not configured");
    } catch (e: any) {
      await sql.query("update outbox set claimed_at = null, error = $2 where id = $1", [row.id, String(e.message)]);
      await audit(sql, row.event_pk, "error", "live_email_unavailable", String(e.message));
      out.failed++;
      continue;
    }
    const res = await adapter.send({ to: row.to_address, subject: row.subject, body: row.body });
    if (res.ok) {
      // the single-use approval link must not stay readable in a live mailbox log
      const body = !row.dry_run && row.kind === "final_headcount" ? String(row.body).replace(/\?t=[A-Za-z0-9_-]+/g, "?t=[removed after sending]") : row.body;
      await sql.query("update outbox set status = 'sent', sent_at = now(), body = $2, error = null, gmail_message_id = $3, thread_id = $4 where id = $1", [row.id, body, res.providerId ?? null, res.threadId ?? null]);
      out.sent++;
    } else if (res.permanent || attempts >= RETRY_CAPS.emailSend) {
      // permanent error, or retry cap reached: abort and escalate (never loop)
      await sql.query("update outbox set status = 'failed', error = $2 where id = $1", [row.id, res.error]);
      await audit(sql, row.event_pk, "error", "mail_failed", `${row.kind} to a recipient failed: ${res.error}`, { outboxId: row.id, permanent: res.permanent });
      if (row.event_pk) {
        await sql.query("insert into host_review_queue (event_pk, guest_pk, reason, detail) values ($1,$2,'email failed',$3)", [row.event_pk, row.guest_pk, `${row.kind} could not be delivered: ${res.error}`]);
      }
      out.failed++;
    } else {
      await sql.query("update outbox set claimed_at = null, error = $2 where id = $1", [row.id, res.error]); // transient: retry next tick
    }
  }
  return out;
}

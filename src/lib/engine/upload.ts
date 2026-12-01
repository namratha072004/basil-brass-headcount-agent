// Event Host -> Excel Intake. The ONLY trigger. Bad file: host told, NOTHING to guests.
import { allowDuplicateEventId } from "../config";
import type { Sql } from "../db/sql";
import { dryRunAdapter, type EmailAdapter } from "../email/adapter";
import { parseWorkbook, validateIntake, type IntakeResult } from "../intake/validate";
import * as T from "../templates";
import { bulkInsert } from "../db/bulk";
import { audit } from "./audit";
import { baseUrl } from "./close";
import { createEvent } from "./createEvent";
import { flushOutbox, queueMail } from "./outbox";

export interface UploadResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  hostNotified: boolean;
  eventPk?: string;
  eventId?: string;
  dashboardUrl?: string;
  /** Every event the file started (a file may hold several). eventPk/eventId/dashboardUrl above are the first. */
  events?: { eventId: string; eventPk: string; dashboardUrl: string }[];
  /** Set when the upload was refused because the event_id already exists: which events (the route only reveals the host's own). */
  duplicates?: { eventId: string; token: string; status: string; name: string }[];
}

function rawEventId(buf: Buffer): string {
  try {
    const wb = parseWorkbook(buf);
    const v = String(wb.sheets["event"]?.rows[0]?.event_id ?? "").trim();
    if (v && !/[\[\]\r\n]/.test(v) && v.length <= 40) return v;
  } catch { /* fall through */ }
  return "EV-UNKNOWN";
}

export async function handleUpload(
  sql: Sql, file: Buffer, opts: { now: Date; emailMode: "dry_run" | "live"; live?: () => Promise<EmailAdapter> },
): Promise<UploadResult> {
  const result: IntakeResult = validateIntake(parseWorkbook(file));
  const dry = opts.emailMode === "dry_run";

  if (!result.ok || !result.event || !result.guests || !result.plans) {
    // Loud: audit + screen (caller) + email to the host if we have a valid host address. Nothing to any guest.
    await audit(sql, null, "error", "bad_file", `Upload rejected: ${result.errors.join(" | ")}`);
    let hostNotified = false;
    if (result.hostEmailForNotice) {
      const recent = await sql.query<any>("select count(*)::int as n from outbox where kind = 'validation_error' and to_address = $1 and created_at > now() - interval '1 hour'", [result.hostEmailForNotice]);
      if ((recent[0]?.n ?? 0) < 3) { // loop cap: at most 3 notices per host address per hour
        const mail = T.validationError({ eventId: rawEventId(file), errors: result.errors, warnings: result.warnings });
        await queueMail(sql, { eventPk: null, guestPk: null, kind: "validation_error", to: result.hostEmailForNotice, subject: mail.subject, body: mail.body, dryRun: dry, keySuffix: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}` });
        await flushOutbox(sql, { dry_run: dryRunAdapter, live: opts.live }, 5);
        hostNotified = true;
      }
    }
    return { ok: false, errors: result.errors, warnings: result.warnings, hostNotified };
  }

  // Event IDs are unique: the same ID twice would mix up replies, subjects and the caterer email. Stopped events free their ID.
  if (!allowDuplicateEventId()) {
    const dups: string[] = []; const dupEvents: { eventId: string; token: string; status: string; name: string }[] = [];
    const seen = new Set<string>();
    for (const plan of result.plans ?? [{ event: result.event, guests: result.guests }]) {
      const id = plan.event.eventId.trim();
      const rows = await sql.query<any>("select status, dashboard_token, event_name from events where lower(trim(event_id)) = lower($1) and status not in ('stopped','replaced') order by started_at desc limit 1", [id]);
      if (rows.length) dups.push(`Event ID ${id} was already uploaded (it is ${rows[0].status === "running" ? "still running" : rows[0].status === "closed" ? "waiting for your approval" : rows[0].status}). Every event needs its own ID. To start it again, stop the earlier event in its Settings tab first, or change the event_id in the file.`);
      if (rows.length) dupEvents.push({ eventId: id, token: rows[0].dashboard_token, status: rows[0].status, name: rows[0].event_name });
      else if (seen.has(id.toLowerCase())) dups.push(`Event ID ${id} appears twice in this file. Every event needs its own ID.`);
      seen.add(id.toLowerCase());
    }
    if (dups.length) {
      await audit(sql, null, "error", "duplicate_event_id", `Upload rejected: ${dups.join(" | ")}`);
      return { ok: false, errors: dups, warnings: result.warnings, hostNotified: false, eventId: result.event.eventId, duplicates: dupEvents };
    }
  }

  const started: { eventId: string; eventPk: string; dashboardUrl: string }[] = [];
  for (const plan of result.plans ?? [{ event: result.event, guests: result.guests }]) {
  const created = await createEvent(sql, plan.event, plan.guests, { now: opts.now, emailMode: opts.emailMode, warnings: result.warnings });
  // Every guest is emailed ONCE at the start (case rule 2). Queued first, then drained (live drains over a few ticks).
  const guestRows = await sql.query<any>("select g.id, c.name, c.email from guests g join guest_contacts c on c.guest_pk = g.id where g.event_pk = $1 order by g.position", [created.pk]);
  // One set-based insert (same idempotency key as queueMail: event, guest, kind, sequence). Nobody is on a do-not-contact list at the start.
  const ev = plan.event;
  await bulkInsert(sql, "outbox", ["event_pk", "guest_pk", "kind", "sequence", "to_address", "subject", "body", "dry_run", "idempotency_key"],
    guestRows.map((g: any) => { const m = T.invite({ eventId: ev.eventId, eventName: ev.eventName, guestName: g.name }); return [created.pk, g.id, "invite", 1, g.email, T.withRef(m.subject, created.refCode), m.body, dry, `${created.pk}:${g.id}:invite:1`]; }),
    "on conflict (idempotency_key) do nothing");
  // demo: one set-based statement marks them all sent. live: send the first batch now (Gmail allows about 60 a minute); ticks drain the rest.
  await flushOutbox(sql, { dry_run: dryRunAdapter, live: opts.live }, dry ? 500 : 30);
  started.push({ eventId: plan.event.eventId, eventPk: created.pk, dashboardUrl: `${baseUrl()}/e/${created.dashboardToken}` });
  }
  const first = started[0]!;
  return { ok: true, errors: [], warnings: result.warnings, hostNotified: false, eventPk: first.eventPk, eventId: first.eventId, dashboardUrl: first.dashboardUrl, events: started };
}

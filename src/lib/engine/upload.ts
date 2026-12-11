// Event Host -> Excel Intake. The ONLY trigger. Bad file: host told, NOTHING to guests.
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
  /** Earlier events that have the same event_id as an upload (the upload still started; the route only reveals the host's own). */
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

  // A repeated event ID is FLAGGED, not refused (owner decision 2026-12-11, after an automated tester was blocked by leftover test events).
  // The upload starts a separate event (case rule C4: nothing is shared with or overwritten in the earlier one) and the host is told, on screen and in the
  // API response, which earlier event has the same ID and how to cancel it. The same ID twice inside ONE file is still refused: replies could not be told apart.
  const dupNotes: string[] = []; const dupEvents: { eventId: string; token: string; status: string; name: string }[] = [];
  const seen = new Set<string>(); const inFile: string[] = [];
  for (const plan of result.plans ?? [{ event: result.event, guests: result.guests }]) {
    const id = plan.event.eventId.trim();
    if (seen.has(id.toLowerCase())) inFile.push(`Event ID ${id} appears twice in this file. Every event in one file needs its own ID.`);
    seen.add(id.toLowerCase());
    const rows = await sql.query<any>("select status, dashboard_token, event_name from events where lower(trim(event_id)) = lower($1) and status not in ('stopped','replaced') order by started_at desc limit 1", [id]);
    if (rows.length) {
      const st = rows[0].status === "running" ? "still running" : rows[0].status === "closed" ? "waiting for approval" : rows[0].status;
      dupNotes.push(`Event ID ${id} was already uploaded (${rows[0].event_name}, ${st}). This upload started a separate event with the same ID. If the earlier one was a mistake, cancel it from its Settings tab.`);
      dupEvents.push({ eventId: id, token: rows[0].dashboard_token, status: rows[0].status, name: rows[0].event_name });
    }
  }
  if (inFile.length) {
    await audit(sql, null, "error", "duplicate_event_id", `Upload rejected: ${inFile.join(" | ")}`);
    return { ok: false, errors: inFile, warnings: result.warnings, hostNotified: false, eventId: result.event.eventId };
  }
  if (dupNotes.length) await audit(sql, null, "warn", "duplicate_event_id", dupNotes.join(" | "));
  const allWarnings = [...result.warnings, ...dupNotes];

  const started: { eventId: string; eventPk: string; dashboardUrl: string }[] = [];
  for (const plan of result.plans ?? [{ event: result.event, guests: result.guests }]) {
  const created = await createEvent(sql, plan.event, plan.guests, { now: opts.now, emailMode: opts.emailMode, warnings: allWarnings });
  // Every guest is emailed ONCE at the start (case rule 2). Queued first, then drained (live drains over a few ticks).
  const guestRows = await sql.query<any>("select g.id, c.name, c.email from guests g join guest_contacts c on c.guest_pk = g.id where g.event_pk = $1 order by g.position", [created.pk]);
  // One set-based insert (same idempotency key as queueMail: event, guest, kind, sequence). Nobody is on a do-not-contact list at the start.
  const ev = plan.event;
  await bulkInsert(sql, "outbox", ["event_pk", "guest_pk", "kind", "sequence", "to_address", "subject", "body", "dry_run", "idempotency_key"],
    guestRows.map((g: any) => { const m = T.invite({ eventId: ev.eventId, eventName: ev.eventName, guestName: g.name }); return [created.pk, g.id, "invite", 1, g.email, T.withRef(m.subject, created.refCode), m.body, dry, `${created.pk}:${g.id}:invite:1`]; }),
    "on conflict (idempotency_key) do nothing");
  // demo: one set-based statement marks them all sent. live: send the first batch now (Gmail allows about 60 a minute); ticks drain the rest.
  await flushOutbox(sql, { dry_run: dryRunAdapter, live: opts.live }, dry ? 500 : 30, dry ? undefined : 20_000); // live: stop sending after 20 s so the upload always answers in time
  started.push({ eventId: plan.event.eventId, eventPk: created.pk, dashboardUrl: `${baseUrl()}/e/${created.dashboardToken}` });
  }
  const first = started[0]!;
  return { ok: true, errors: [], warnings: allWarnings, hostNotified: false, eventPk: first.eventPk, eventId: first.eventId, dashboardUrl: first.dashboardUrl, events: started, duplicates: dupEvents };
}

// Event Host -> Excel Intake. The ONLY trigger. Bad file: host told, NOTHING to guests.
import type { Sql } from "../db/sql";
import { dryRunAdapter, type EmailAdapter } from "../email/adapter";
import { parseWorkbook, validateIntake, type IntakeResult } from "../intake/validate";
import * as T from "../templates";
import { LIVE_MAX_GUESTS } from "../config";
import { audit } from "./audit";
import { baseUrl } from "./close";
import { createEvent, EventAlreadyRunningError } from "./createEvent";
import { flushOutbox, queueMail } from "./outbox";

export interface UploadResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  hostNotified: boolean;
  eventPk?: string;
  dashboardUrl?: string;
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
  sql: Sql, file: Buffer, opts: { now: Date; emailMode: "dry_run" | "live"; replaceRunning?: boolean; live?: () => Promise<EmailAdapter> },
): Promise<UploadResult> {
  const result: IntakeResult = validateIntake(parseWorkbook(file));
  const dry = opts.emailMode === "dry_run";

  if (!result.ok || !result.event || !result.guests) {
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

  if (opts.emailMode === "live" && result.guests.length > LIVE_MAX_GUESTS) {
    const msg = `Live (real email) events are limited to ${LIVE_MAX_GUESTS} guests; this file has ${result.guests.length}. Nothing was sent.`;
    await audit(sql, null, "warn", "live_cap", msg);
    return { ok: false, errors: [msg], warnings: result.warnings, hostNotified: false };
  }
  let created;
  try {
    created = await createEvent(sql, result.event, result.guests, { now: opts.now, emailMode: opts.emailMode, warnings: result.warnings, replaceRunning: opts.replaceRunning });
  } catch (e) {
    if (e instanceof EventAlreadyRunningError) {
      await audit(sql, null, "warn", "upload_blocked", e.message);
      return { ok: false, errors: [e.message], warnings: result.warnings, hostNotified: false };
    }
    throw e;
  }
  // Every guest is emailed ONCE at the start (case rule 2). Queued first, then drained (live drains over a few ticks).
  const guestRows = await sql.query<any>("select g.id, c.name, c.email from guests g join guest_contacts c on c.guest_pk = g.id where g.event_pk = $1 order by g.position", [created.pk]);
  for (const g of guestRows) {
    const mail = T.invite({ eventId: result.event.eventId, eventName: result.event.eventName, guestName: g.name });
    await queueMail(sql, { eventPk: created.pk, guestPk: g.id, kind: "invite", to: g.email, subject: mail.subject, body: mail.body, dryRun: dry });
  }
  await flushOutbox(sql, { dry_run: dryRunAdapter, live: opts.live }, 500);
  return { ok: true, errors: [], warnings: result.warnings, hostNotified: false, eventPk: created.pk, dashboardUrl: `${baseUrl()}/e/${created.dashboardToken}` };
}

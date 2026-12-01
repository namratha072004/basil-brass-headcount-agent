// Excel intake validation: pure functions. Case rule 13 + owner decisions O2, O4, O13.
// A bad file => the host is told what is wrong and NOTHING goes to any guest.
import * as XLSX from "xlsx";
import { VIP_SEATS_RESERVED, WINDOW_WARN_MINUTES, allowMultiEventFile } from "../config";

export interface EventInput {
  eventId: string;
  eventName: string;
  venueCapacity: number;
  hostEmail: string;
  catererEmail: string | null;
  reminderGapMinutes: number;
  rsvpWindowMinutes: number;
}
export interface GuestInput {
  guestId: string;
  name: string;
  email: string;
  vip: boolean;
}
export interface IntakeResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  event?: EventInput;
  guests?: GuestInput[];
  /** Every event in the file with its own guests (one entry for a single-event file). */
  plans?: EventPlan[];
  /** A usable host address even if the file is otherwise bad, so the host can be emailed. */
  hostEmailForNotice: string | null;
}

export interface RawWorkbook {
  readable: boolean;
  sheets: Record<string, { headers: string[]; rows: Record<string, unknown>[] }>;
}

const EMAIL_RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;
export const isEmail = (s: string) => EMAIL_RE.test(s);

const norm = (s: unknown) => String(s ?? "").trim();
const normKey = (s: unknown) => norm(s).toLowerCase().replace(/\s+/g, "_");

export function parseWorkbook(buf: ArrayBuffer | Uint8Array | Buffer): RawWorkbook {
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(buf, { type: "buffer", cellDates: false });
  } catch {
    return { readable: false, sheets: {} };
  }
  const sheets: RawWorkbook["sheets"] = {};
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    if (!ws) continue;
    const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: "", raw: true, blankrows: false });
    const headers = (grid[0] ?? []).map(normKey);
    const rows = grid.slice(1).map((r) => {
      const o: Record<string, unknown> = {};
      headers.forEach((h, i) => {
        if (h) o[h] = (r as unknown[])[i] ?? "";
      });
      return o;
    });
    sheets[normKey(name)] = { headers, rows: rows.filter((o) => Object.values(o).some((v) => norm(v) !== "")) };
  }
  return { readable: true, sheets };
}

function positiveInt(v: unknown): number | null {
  if (typeof v === "number") return Number.isInteger(v) && v > 0 ? v : null;
  const s = norm(v);
  return /^\d+$/.test(s) && Number(s) > 0 ? Number(s) : null;
}

const GUEST_COLS = ["guest_id", "name", "email", "vip"];
const EVENT_COLS = ["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes"];

export interface EventPlan { event: EventInput; guests: GuestInput[] }

export function validateIntake(wb: RawWorkbook, opts: { allowMultiEvent?: boolean } = {}): IntakeResult {
  const allowMulti = opts.allowMultiEvent ?? allowMultiEventFile();
  const errors: string[] = [];
  const warnings: string[] = [];
  let hostEmailForNotice: string | null = null;

  if (!wb.readable) {
    return { ok: false, errors: ["The file could not be read as an Excel workbook (.xlsx). Nothing was sent to any guest."], warnings, hostEmailForNotice };
  }

  const gSheet = wb.sheets["guests"];
  const eSheet = wb.sheets["event"];
  if (!gSheet) errors.push('The sheet "Guests" is missing.');
  if (!eSheet) errors.push('The sheet "Event" is missing.');

  // ---- Event sheet: one row per event. A file may hold one event or several.
  const events: EventInput[] = [];
  let eventRowsBad = false;
  if (eSheet) {
    const missing = EVENT_COLS.filter((c) => !eSheet.headers.includes(c));
    if (missing.length) { errors.push(`Event sheet: missing column(s): ${missing.join(", ")}.`); eventRowsBad = true; }
    if (eSheet.rows.length === 0) { errors.push("Event sheet: there is no event row (it must have exactly one)."); eventRowsBad = true; }
    else if (eSheet.rows.length > 1 && !allowMulti) { errors.push(`Event sheet: it has ${eSheet.rows.length} rows; it must have exactly one (one event per file). Nothing was sent to any guest.`); eventRowsBad = true; }
    const multi = eSheet.rows.length > 1;
    if (missing.length === 0 && !(eSheet.rows.length > 1 && !allowMulti)) eSheet.rows.forEach((r, idx) => {
      const where = `Event sheet, row ${idx + 2}`;
      const before = errors.length;
      const eventId = norm(r.event_id);
      const eventName = norm(r.event_name);
      const hostEmail = norm(r.host_email);
      const catererRaw = norm(r.caterer_email); // DECISION PENDING O1: optional column
      if (!eventId) errors.push(`${where}: event_id is empty.`);
      else if (/[\[\]\r\n]/.test(eventId) || eventId.length > 40) errors.push(`${where}: event_id must be at most 40 characters with no square brackets or line breaks.`);
      else if (events.some((e) => e.eventId === eventId) || eSheet.rows.slice(0, idx).some((o) => norm(o.event_id) === eventId)) errors.push(`${where}: event_id ${eventId} appears more than once; each event needs its own id.`);
      if (!eventName) errors.push(`${where}: event_name is empty.`);

      // DECISION PENDING O2: empty host_email means nobody to tell. Loud error on the upload screen; nothing to guests.
      if (!hostEmail) errors.push(`${where}: host_email is empty, so there is nobody to report to. Nothing was sent to any guest.`);
      else if (!isEmail(hostEmail)) errors.push(`${where}: host_email "${hostEmail}" is not a valid email address.`);
      else if (!hostEmailForNotice) hostEmailForNotice = hostEmail;

      if (catererRaw && !isEmail(catererRaw)) errors.push(`${where}: caterer_email "${catererRaw}" is not a valid email address.`);

      // DECISION PENDING O13: numeric rules
      const cap = positiveInt(r.venue_capacity);
      const gap = positiveInt(r.reminder_gap_minutes);
      const win = positiveInt(r.rsvp_window_minutes);
      if (cap === null) errors.push(`${where}: venue_capacity "${norm(r.venue_capacity)}" must be a whole number above zero.`);
      if (gap === null) errors.push(`${where}: reminder_gap_minutes "${norm(r.reminder_gap_minutes)}" must be a whole number above zero.`);
      if (win === null) errors.push(`${where}: rsvp_window_minutes "${norm(r.rsvp_window_minutes)}" must be a whole number above zero.`);
      if (gap !== null && win !== null) {
        if (win < gap) errors.push(`${where}: the RSVP window (${win} min) is shorter than the reminder gap (${gap} min), so no reminder could ever be sent.`);
        else if (win === gap) warnings.push(`${multi ? eventId + ": " : ""}The RSVP window equals the reminder gap (${win} min): no reminder will be sent before the window closes.`);
      }
      if (win !== null && win > WINDOW_WARN_MINUTES)
        warnings.push(`${multi ? eventId + ": " : ""}The RSVP window is ${win} minutes. The owner expects the result within two hours (${WINDOW_WARN_MINUTES} minutes) of the upload, so this cannot be met.`);

      if (errors.length === before && cap !== null && gap !== null && win !== null)
        events.push({ eventId, eventName, venueCapacity: cap, hostEmail, catererEmail: catererRaw || null, reminderGapMinutes: gap, rsvpWindowMinutes: win });
      else eventRowsBad = true;
    });
  }

  // ---- Guests sheet. Optional column event_id says which event a guest belongs to; required when the file has several events.
  const plans: EventPlan[] = [];
  if (gSheet) {
    const missing = GUEST_COLS.filter((c) => !gSheet.headers.includes(c));
    if (missing.length) errors.push(`Guests sheet: missing column(s): ${missing.join(", ")}.`);
    if (gSheet.rows.length === 0) errors.push("Guests sheet: the guest list is empty.");
    const manyEvents = allowMulti && (eSheet?.rows.length ?? 0) > 1;
    const hasEventCol = gSheet.headers.includes("event_id");
    if (manyEvents && !hasEventCol && missing.length === 0 && gSheet.rows.length > 0)
      errors.push(`Guests sheet: the Event sheet lists ${eSheet!.rows.length} events, so the Guests sheet needs an event_id column saying which event each guest is invited to. Nothing was sent to any guest.`);

    if (missing.length === 0 && gSheet.rows.length > 0 && !(manyEvents && !hasEventCol)) {
      const knownIds = new Set((eSheet?.rows ?? []).map((r) => norm(r.event_id)).filter(Boolean));
      const onlyId = eSheet?.rows.length === 1 ? norm(eSheet.rows[0]!.event_id) : "";
      const by = new Map<string, { list: GuestInput[]; ids: Map<string, number>; emails: Map<string, string> }>();
      let guestErrors = 0;
      gSheet.rows.forEach((r, i) => {
        const row = i + 2; // Excel row number (header is row 1)
        const guestId = norm(r.guest_id);
        const name = norm(r.name);
        const email = norm(r.email);
        const vipRaw = norm(r.vip).toLowerCase();
        const label = guestId ? `${guestId} (row ${row})` : `row ${row}`;
        const bad = (msg: string, col = "") => { errors.push(`Guests sheet, ${label}: ${msg}${col ? ` (column ${col})` : ""}`); guestErrors++; };
        let evId = hasEventCol ? norm(r.event_id) : onlyId;
        if (hasEventCol && !evId && !manyEvents) evId = onlyId;
        if (!evId && manyEvents) { bad("event_id is empty, so it is not clear which event this guest is invited to.", "event_id"); evId = "?"; }
        else if (evId && !knownIds.has(evId) && eSheet) { bad(`event_id "${evId}" is not on the Event sheet.`, "event_id"); evId = "?"; }
        const grp = by.get(evId) ?? { list: [], ids: new Map<string, number>(), emails: new Map<string, string>() }; by.set(evId, grp);
        if (!guestId) bad("guest_id is empty.", "guest_id");
        else if (grp.ids.has(guestId)) bad(`duplicate guest_id (also on row ${grp.ids.get(guestId)}).`, "guest_id");
        else grp.ids.set(guestId, row);
        if (!email) bad("email is missing.", "email");
        else if (!isEmail(email)) bad(`email "${email}" is not a valid email address.`, "email");
        else {
          const k = email.toLowerCase();
          if (grp.emails.has(k)) bad(`duplicate email ${email} (also used by ${grp.emails.get(k)}).`, "email");
          else grp.emails.set(k, guestId || `row ${row}`);
        }
        // DECISION PENDING O13: vip must be Yes or No (case-insensitive); blank means No
        if (vipRaw !== "" && vipRaw !== "yes" && vipRaw !== "no") bad(`vip "${norm(r.vip)}" must be Yes or No (blank counts as No).`, "vip");
        if (!name) warnings.push(`Guests sheet, ${label}: name is empty; the invite will say "Hello".`);
        grp.list.push({ guestId, name, email, vip: vipRaw === "yes" });
      });
      for (const ev of events) {
        const list = by.get(ev.eventId)?.list ?? [];
        if (list.length === 0) { errors.push(`${manyEvents ? `Event ${ev.eventId}: ` : ""}no guests are invited to this event.`); guestErrors++; continue; }
        const vipCount = list.filter((g) => g.vip).length;
        if (vipCount * VIP_SEATS_RESERVED > ev.venueCapacity) {
          // DECISION PENDING O4
          errors.push(`${manyEvents ? `Event ${ev.eventId}: ` : ""}capacity is smaller than two seats per VIP: venue_capacity is ${ev.venueCapacity} but ${vipCount} VIP(s) need ${vipCount * VIP_SEATS_RESERVED} reserved seats.`);
          guestErrors++; continue;
        }
        plans.push({ event: ev, guests: list });
      }
      if (guestErrors > 0) plans.length = 0;
    }
  }

  const ok = errors.length === 0 && !eventRowsBad && plans.length > 0 && plans.length === events.length;
  const first = ok ? plans[0] : undefined;
  return { ok, errors, warnings, event: first?.event, guests: first?.guests, plans: ok ? plans : undefined, hostEmailForNotice };
}

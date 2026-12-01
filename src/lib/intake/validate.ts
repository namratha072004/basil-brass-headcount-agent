// Excel intake validation: pure functions. Case rule 13 + owner decisions O2, O4, O13.
// A bad file => the host is told what is wrong and NOTHING goes to any guest.
import * as XLSX from "xlsx";
import { GUEST_CEILING, VIP_SEATS_RESERVED, WINDOW_WARN_MINUTES } from "../config";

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

export function validateIntake(wb: RawWorkbook): IntakeResult {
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

  // ---- Event sheet
  let event: EventInput | undefined;
  if (eSheet) {
    const missing = EVENT_COLS.filter((c) => !eSheet.headers.includes(c));
    if (missing.length) errors.push(`Event sheet: missing column(s): ${missing.join(", ")}.`);
    if (eSheet.rows.length === 0) errors.push("Event sheet: there is no event row (it must have exactly one).");
    else if (eSheet.rows.length > 1) errors.push(`Event sheet: it has ${eSheet.rows.length} rows; it must have exactly one (one event per file).`);

    const r = eSheet.rows[0];
    if (r && missing.length === 0) {
      const eventId = norm(r.event_id);
      const eventName = norm(r.event_name);
      const hostEmail = norm(r.host_email);
      const catererRaw = norm(r.caterer_email); // DECISION PENDING O1: optional column
      if (!eventId) errors.push("Event sheet: event_id is empty.");
      else if (/[\[\]\r\n]/.test(eventId) || eventId.length > 40) errors.push("Event sheet: event_id must be at most 40 characters with no square brackets or line breaks.");
      if (!eventName) errors.push("Event sheet: event_name is empty.");

      // DECISION PENDING O2: empty host_email means nobody to tell. Loud error on the upload screen; nothing to guests.
      if (!hostEmail) errors.push("Event sheet: host_email is empty, so there is nobody to report to. Nothing was sent to any guest.");
      else if (!isEmail(hostEmail)) errors.push(`Event sheet: host_email "${hostEmail}" is not a valid email address.`);
      else hostEmailForNotice = hostEmail;

      if (catererRaw && !isEmail(catererRaw)) errors.push(`Event sheet: caterer_email "${catererRaw}" is not a valid email address.`);

      // DECISION PENDING O13: numeric rules
      const cap = positiveInt(r.venue_capacity);
      const gap = positiveInt(r.reminder_gap_minutes);
      const win = positiveInt(r.rsvp_window_minutes);
      if (cap === null) errors.push(`Event sheet: venue_capacity "${norm(r.venue_capacity)}" must be a whole number above zero.`);
      if (gap === null) errors.push(`Event sheet: reminder_gap_minutes "${norm(r.reminder_gap_minutes)}" must be a whole number above zero.`);
      if (win === null) errors.push(`Event sheet: rsvp_window_minutes "${norm(r.rsvp_window_minutes)}" must be a whole number above zero.`);
      if (gap !== null && win !== null) {
        if (win < gap) errors.push(`Event sheet: the RSVP window (${win} min) is shorter than the reminder gap (${gap} min), so no reminder could ever be sent.`);
        else if (win === gap) warnings.push(`The RSVP window equals the reminder gap (${win} min): no reminder will be sent before the window closes.`);
      }
      if (win !== null && win > WINDOW_WARN_MINUTES)
        warnings.push(`The RSVP window is ${win} minutes. The owner expects the result within two hours (${WINDOW_WARN_MINUTES} minutes) of the upload, so this cannot be met.`);

      if (eventId && eventName && hostEmail && isEmail(hostEmail) && cap !== null && gap !== null && win !== null && !(catererRaw && !isEmail(catererRaw)) && !/[\[\]\r\n]/.test(eventId) && eventId.length <= 40) {
        event = { eventId, eventName, venueCapacity: cap, hostEmail, catererEmail: catererRaw || null, reminderGapMinutes: gap, rsvpWindowMinutes: win };
      }
    }
  }

  // ---- Guests sheet
  let guests: GuestInput[] | undefined;
  if (gSheet) {
    const missing = GUEST_COLS.filter((c) => !gSheet.headers.includes(c));
    if (missing.length) errors.push(`Guests sheet: missing column(s): ${missing.join(", ")}.`);
    if (gSheet.rows.length === 0) errors.push("Guests sheet: the guest list is empty.");

    if (missing.length === 0 && gSheet.rows.length > 0) {
      const list: GuestInput[] = [];
      const seenIds = new Map<string, number>();
      const seenEmails = new Map<string, string>();
      let guestErrors = 0;
      gSheet.rows.forEach((r, i) => {
        const row = i + 2; // Excel row number (header is row 1)
        const guestId = norm(r.guest_id);
        const name = norm(r.name);
        const email = norm(r.email);
        const vipRaw = norm(r.vip).toLowerCase();
        const label = guestId ? `${guestId} (row ${row})` : `row ${row}`;
        const bad = (msg: string) => {
          errors.push(`Guests sheet, ${label}: ${msg}`);
          guestErrors++;
        };
        if (!guestId) bad("guest_id is empty.");
        else if (seenIds.has(guestId)) bad(`duplicate guest_id (also on row ${seenIds.get(guestId)}).`);
        else seenIds.set(guestId, row);
        if (!email) bad("email is missing.");
        else if (!isEmail(email)) bad(`email "${email}" is not a valid email address.`);
        else {
          const k = email.toLowerCase();
          if (seenEmails.has(k)) bad(`duplicate email ${email} (also used by ${seenEmails.get(k)}).`);
          else seenEmails.set(k, guestId || `row ${row}`);
        }
        // DECISION PENDING O13: vip must be Yes or No (case-insensitive); blank means No
        if (vipRaw !== "" && vipRaw !== "yes" && vipRaw !== "no") bad(`vip "${norm(r.vip)}" must be Yes or No (blank counts as No).`);
        if (!name) warnings.push(`Guests sheet, ${label}: name is empty; the invite will say "Hello".`);
        list.push({ guestId, name, email, vip: vipRaw === "yes" });
      });
      if (guestErrors === 0) guests = list;

      const vipCount = list.filter((g) => g.vip).length;
      if (event && vipCount * VIP_SEATS_RESERVED > event.venueCapacity) {
        // DECISION PENDING O4
        errors.push(`capacity is smaller than two seats per VIP: venue_capacity is ${event.venueCapacity} but ${vipCount} VIP(s) need ${vipCount * VIP_SEATS_RESERVED} reserved seats.`);
        guests = undefined;
      }
      if (list.length > GUEST_CEILING) warnings.push(`The guest list has ${list.length} guests; the agent is sized for up to ${GUEST_CEILING}.`);
    }
  }

  const ok = errors.length === 0 && !!event && !!guests;
  return { ok, errors, warnings, event: ok ? event : undefined, guests: ok ? guests : undefined, hostEmailForNotice };
}

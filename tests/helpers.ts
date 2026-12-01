import * as XLSX from "xlsx";

export type Cell = string | number | null;
export const GUEST_HEADER = ["guest_id", "name", "email", "vip"];
export const EVENT_HEADER = ["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes"];

export function makeWorkbook(opts: { guests?: Cell[][] | null; event?: Cell[][] | null; guestHeader?: string[]; eventHeader?: string[] }): Buffer {
  const wb = XLSX.utils.book_new();
  if (opts.guests !== null) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([opts.guestHeader ?? GUEST_HEADER, ...(opts.guests ?? [["G001", "Neha Joshi", "neha.joshi@example.com", "Yes"]])]), "Guests");
  }
  if (opts.event !== null) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([opts.eventHeader ?? EVENT_HEADER, ...(opts.event ?? [["EV-01", "Annual Client Dinner", 60, "host@example.com", 15, 45]])]), "Event");
  }
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

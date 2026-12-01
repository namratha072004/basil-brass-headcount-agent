// The attendance list as an Excel file for the host. No email addresses. Pure: rows in, workbook bytes out.
import * as XLSX from "xlsx";
import { decisionLabel, reasonFor, type ReasonGuest } from "./reason";

const DIET: Record<string, string> = { veg: "Veg", non_veg: "Non-veg", jain: "Jain", not_stated: "Not stated" };
export interface AttendanceInput {
  eventId: string; eventName: string; closed: boolean; capacity: number; total: number;
  diets: { veg: number; non_veg: number; jain: number; not_stated: number }; allergies: { text: string; count: number }[];
  guests: (ReasonGuest & { guest_id: string; name: string; people?: { diet: string; allergy: string | null }[] })[];
}

export function buildAttendanceWorkbook(a: AttendanceInput): Buffer {
  const wb = XLSX.utils.book_new();
  const head = ["guest_id", "name", "vip", "decision", "seats", "diets", "reason"];
  const rows = a.guests.map((g) => [g.guest_id, g.name, g.vip ? "Yes" : "No", decisionLabel(g), g.seats_given,
    (g.people ?? []).slice(0, g.seats_given).map((p) => DIET[p.diet] + (p.allergy ? ` (${p.allergy})` : "")).join("; "), reasonFor(g, a.closed)]);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([head, ...rows]), "Attendance");
  const summary: (string | number)[][] = [["Event", `${a.eventName} [${a.eventId}]`], ["Status", a.closed ? "Final" : "Preview (window still open)"], ["Total headcount (including plus-ones)", a.total], ["Venue capacity", a.capacity],
    ["Veg", a.diets.veg], ["Non-veg", a.diets.non_veg], ["Jain", a.diets.jain], ["Not stated", a.diets.not_stated], ...a.allergies.map((x): (string | number)[] => [`Allergy (${x.text})`, x.count])];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summary), "Summary");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

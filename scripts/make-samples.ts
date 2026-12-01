// Generates the test spreadsheets in samples/ and public/samples/ (served by the app at /samples/<file>).
// Run: npx tsx scripts/make-samples.ts
import { mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import * as XLSX from "xlsx";

type Cell = string | number;
const GH = ["guest_id", "name", "email", "vip"];
const EH = ["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes"];
const names = ["Neha Joshi", "Raj Mehta", "Asha Rao", "Kabir Shah", "Meera Iyer", "Dev Nair", "Isha Kapoor", "Arjun Rao", "Tara Sen", "Vikram Das", "Pooja Nair", "Sameer Jain"];
const guests = (n: number, vipIdx: number[] = []): Cell[][] =>
  Array.from({ length: n }, (_, i) => [`G${String(i + 1).padStart(3, "0")}`, names[i % names.length]! + (i >= names.length ? ` ${i}` : ""), `guest${i + 1}@example.com`, vipIdx.includes(i + 1) ? "Yes" : "No"]);
const ev = (id: string, name: string, cap: Cell, host: string, gap: Cell, win: Cell, caterer?: string) => ({ head: caterer ? [...EH, "caterer_email"] : EH, row: caterer ? [id, name, cap, host, gap, win, caterer] : [id, name, cap, host, gap, win] });

function book(opts: { guests?: Cell[][] | null; guestHead?: string[]; event?: { head: string[]; rows: Cell[][] } | null }): Buffer {
  const wb = XLSX.utils.book_new();
  if (opts.guests !== null) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([opts.guestHead ?? GH, ...(opts.guests ?? [])]), "Guests");
  if (opts.event !== null && opts.event) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([opts.event.head, ...opts.event.rows]), "Event");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
const E = (id: string, name: string, cap: Cell, host: string, gap: Cell, win: Cell, caterer?: string) => { const x = ev(id, name, cap, host, gap, win, caterer); return { head: x.head, rows: [x.row] }; };
const H = "host@example.com";

const files: Record<string, Buffer> = {
  // ---------- VALID: should be accepted and can be run end to end ----------
  "valid_02_dinner_10_guests_2_vips_tight_capacity.xlsx": book({ guests: guests(10, [1, 2]), event: E("EV-V02", "Client Dinner (tight capacity)", 8, H, 15, 45) }),
  "valid_03_other_timing_gap20_window60_with_caterer_email.xlsx": book({ guests: guests(5, [1]), event: E("EV-V03", "Offsite Dinner (gap 20, window 60)", 10, H, 20, 60, "caterer@example.com") }),
  "valid_04_boundary_capacity_exactly_2_seats_per_vip.xlsx": book({ guests: guests(5, [1, 2, 3]), event: E("EV-V04", "Boundary: capacity = 2 x VIPs", 6, H, 15, 45) }),
  "valid_05_boundary_120_guests_window_120.xlsx": book({ guests: guests(120, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), event: E("EV-V05", "Boundary: 120 guests, 120 minute window", 100, H, 30, 120) }),
  "valid_06_window_over_120_minutes_warning_only.xlsx": book({ guests: guests(6, [1]), event: E("EV-V06", "Warning case: window 180 minutes", 20, H, 30, 180) }),
  "valid_08_two_events_in_one_file.xlsx": book({
    guestHead: [...GH, "event_id"],
    guests: [...guests(4, [1]).map((g) => [...g, "EV-M01"]), ...guests(3).map((g, i) => [`G${String(i + 1).padStart(3, "0")}`, g[1]!, `other${i + 1}@example.com`, "No", "EV-M02"])],
    event: { head: EH, rows: [["EV-M01", "Launch Dinner", 8, H, 15, 45], ["EV-M02", "Partner Lunch", 10, H, 20, 60]] },
  }),
  "valid_07_vip_values_mixed_case_and_blank.xlsx": book({ guests: [["G001", "Neha Joshi", "guest1@example.com", "yes"], ["G002", "Raj Mehta", "guest2@example.com", "NO"], ["G003", "Asha Rao", "guest3@example.com", ""], ["G004", "Kabir Shah", "guest4@example.com", "YES"]], event: E("EV-V07", "VIP column variants", 12, H, 15, 45) }),
  // ---------- INVALID: must be REJECTED, host told, nothing sent to any guest ----------
  "invalid_01_missing_guests_sheet.xlsx": book({ guests: null, event: E("EV-X01", "Missing Guests sheet", 10, H, 15, 45) }),
  "invalid_02_missing_event_sheet.xlsx": book({ guests: guests(3), event: null }),
  "invalid_03_empty_guest_list.xlsx": book({ guests: [], event: E("EV-X03", "Empty guest list", 10, H, 15, 45) }),
  "invalid_04_one_guest_has_no_email.xlsx": book({ guests: [["G001", "Neha Joshi", "guest1@example.com", "No"], ["G002", "Raj Mehta", "", "No"], ["G003", "Asha Rao", "guest3@example.com", "No"]], event: E("EV-X04", "Guest without email", 10, H, 15, 45) }),
  "invalid_05_host_email_empty.xlsx": book({ guests: guests(3), event: E("EV-X05", "No host email", 10, "", 15, 45) }),
  "invalid_06_duplicate_guest_id_and_email.xlsx": book({ guests: [["G001", "Neha Joshi", "guest1@example.com", "No"], ["G001", "Raj Mehta", "guest2@example.com", "No"], ["G003", "Asha Rao", "GUEST1@example.com", "No"]], event: E("EV-X06", "Duplicates", 10, H, 15, 45) }),
  "invalid_07_vip_value_is_maybe.xlsx": book({ guests: [["G001", "Neha Joshi", "guest1@example.com", "Maybe"], ["G002", "Raj Mehta", "guest2@example.com", "No"]], event: E("EV-X07", "Bad VIP value", 10, H, 15, 45) }),
  "invalid_08_capacity_is_text.xlsx": book({ guests: guests(3), event: E("EV-X08", "Capacity not a number", "sixty", H, 15, 45) }),
  "invalid_09_capacity_is_zero.xlsx": book({ guests: guests(3), event: E("EV-X09", "Capacity zero", 0, H, 15, 45) }),
  "invalid_10_window_shorter_than_gap.xlsx": book({ guests: guests(3), event: E("EV-X10", "Window shorter than gap", 10, H, 30, 20) }),
  "invalid_11_capacity_smaller_than_2_seats_per_vip.xlsx": book({ guests: guests(6, [1, 2, 3, 4]), event: E("EV-X11", "Capacity below 2 per VIP", 7, H, 15, 45) }),
  "invalid_12_guest_email_not_an_email.xlsx": book({ guests: [["G001", "Neha Joshi", "not-an-email", "No"], ["G002", "Raj Mehta", "guest2@example.com", "No"]], event: E("EV-X12", "Bad email format", 10, H, 15, 45) }),
  "invalid_13_two_event_rows.xlsx": book({ guests: guests(3), event: { head: EH, rows: [["EV-X13", "Row one", 10, H, 15, 45], ["EV-X14", "Row two", 10, H, 15, 45]] } }),
  "invalid_14_not_an_excel_file.xlsx": Buffer.from("this is plain text, not a spreadsheet"),
};

mkdirSync("public/samples", { recursive: true }); mkdirSync("samples", { recursive: true });
for (const [name, buf] of Object.entries(files)) { writeFileSync(`public/samples/${name}`, buf); writeFileSync(`samples/${name}`, buf); }
copyFileSync("samples/BasilBrass_Input_Template.xlsx", "public/samples/valid_01_original_template_1_guest.xlsx");
console.log(`wrote ${Object.keys(files).length + 1} files`);

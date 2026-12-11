# Sample spreadsheets

All addresses use example.com (reserved, never delivered). Download from the live app at `/samples/<file>` or from this folder. Regenerate with `npx tsx scripts/make-samples.ts`.

## Valid files: must be accepted
| File | What it should do |
|---|---|
| `valid_01_original_template_1_guest.xlsx` | Accepted. 1 guest (G001, VIP). The original template from the case. |
| `valid_02_dinner_10_guests_2_vips_tight_capacity.xlsx` | Accepted. 10 guests, 2 VIPs (G001, G002), capacity 8: 4 seats reserved for VIPs, 4 open. Good for waitlist, release at close, escalation. |
| `valid_03_other_timing_gap20_window60_with_caterer_email.xlsx` | Accepted. Gap 20, window 60 (nothing hard-coded). Event sheet has the optional caterer_email column, so the approve page uses it. |
| `valid_04_boundary_capacity_exactly_2_seats_per_vip.xlsx` | Accepted (boundary). Capacity 6 = exactly 2 seats x 3 VIPs. |
| `valid_05_boundary_120_guests_window_120.xlsx` | Accepted (boundary). 120 guests (10 VIPs), capacity 100, window exactly 120 minutes: no warning. |
| `valid_06_window_over_120_minutes_warning_only.xlsx` | Accepted with a WARNING only: window is 180 minutes (owner expects a result within two hours). |
| `valid_08_two_events_in_one_file.xlsx` | Accepted ONLY when `ALLOW_MULTI_EVENT_FILE=true` (off by default: one file is one event, so the default server rejects it and the home page lists `invalid_15` instead). Two events (EV-M01, EV-M02) in one file; the Guests sheet has an event_id column saying who is invited to which. Both start. |
| `valid_07_vip_values_mixed_case_and_blank.xlsx` | Accepted. VIP column written as yes / NO / blank / YES: case-insensitive, blank = No. |

## Invalid files: must be rejected (host told, NOTHING sent to any guest)
| File | What it should do |
|---|---|
| `invalid_01_missing_guests_sheet.xlsx` | Rejected: the sheet Guests is missing. |
| `invalid_02_missing_event_sheet.xlsx` | Rejected: the sheet Event is missing. |
| `invalid_03_empty_guest_list.xlsx` | Rejected: the guest list is empty. |
| `invalid_04_one_guest_has_no_email.xlsx` | Rejected: G002 has no email. The WHOLE file is blocked (no partial send). |
| `invalid_05_host_email_empty.xlsx` | Rejected: host_email is empty (nobody to tell). |
| `invalid_06_duplicate_guest_id_and_email.xlsx` | Rejected: duplicate guest_id and duplicate email. |
| `invalid_07_vip_value_is_maybe.xlsx` | Rejected: vip value Maybe (must be Yes or No). |
| `invalid_08_capacity_is_text.xlsx` | Rejected: venue_capacity is text. |
| `invalid_09_capacity_is_zero.xlsx` | Rejected: venue_capacity is zero. |
| `invalid_10_window_shorter_than_gap.xlsx` | Rejected: RSVP window (20) shorter than the reminder gap (30). |
| `invalid_11_capacity_smaller_than_2_seats_per_vip.xlsx` | Rejected: capacity is smaller than two seats per VIP (7 < 4 VIPs x 2). |
| `invalid_12_guest_email_not_an_email.xlsx` | Rejected: a guest email is not an email address. |
| `invalid_13_two_event_rows.xlsx` | Rejected: the Event sheet lists two events but the Guests sheet has no event_id column, so it is not clear who is invited to which. |
| `invalid_14_not_an_excel_file.xlsx` | Rejected: not an Excel workbook. |

import UploadForm from "./UploadForm";
import { emailMode } from "@/lib/email";
import { readerProvider } from "@/lib/reader";

export const dynamic = "force-dynamic";

const VALID = ["valid_01_original_template_1_guest.xlsx", "valid_02_dinner_10_guests_2_vips_tight_capacity.xlsx", "valid_03_other_timing_gap20_window60_with_caterer_email.xlsx", "valid_04_boundary_capacity_exactly_2_seats_per_vip.xlsx", "valid_05_boundary_120_guests_window_120.xlsx", "valid_06_window_over_120_minutes_warning_only.xlsx", "valid_07_vip_values_mixed_case_and_blank.xlsx"];
const INVALID = ["invalid_01_missing_guests_sheet.xlsx", "invalid_02_missing_event_sheet.xlsx", "invalid_03_empty_guest_list.xlsx", "invalid_04_one_guest_has_no_email.xlsx", "invalid_05_host_email_empty.xlsx", "invalid_06_duplicate_guest_id_and_email.xlsx", "invalid_07_vip_value_is_maybe.xlsx", "invalid_08_capacity_is_text.xlsx", "invalid_09_capacity_is_zero.xlsx", "invalid_10_window_shorter_than_gap.xlsx", "invalid_11_capacity_smaller_than_2_seats_per_vip.xlsx", "invalid_12_guest_email_not_an_email.xlsx", "invalid_13_two_event_rows.xlsx", "invalid_14_not_an_excel_file.xlsx"];
const nice = (f: string) => f.replace(".xlsx", "").split("_").slice(2).join(" ");

export default function Home() {
  const mode = emailMode();
  return (
    <>
      <h1>Upload the guest list</h1>
      <p className="mute">One Excel file for one event: a sheet <b>Guests</b> (guest_id, name, email, vip) and a sheet <b>Event</b> (event_id, event_name, venue_capacity, host_email, reminder_gap_minutes, rsvp_window_minutes; optional caterer_email). The upload is the only trigger: after it, every guest is invited, chased, read and seated automatically. <a href="/BasilBrass_Input_Template.xlsx">Download the template</a>.</p>
      {mode === "live" && <div className="banner bad"><b>LIVE mode.</b> Real emails are sent from the agency Gmail to every address in your file (guests and host). Use your own addresses to test. Tick &quot;Demo mode&quot; below to send nothing.</div>}
      {mode === "dry_run" && <div className="banner info"><b>Demo mode (dry_run).</b> No real email is sent. Emails appear in the event&apos;s <b>Mailbox</b>; you type guest replies into <b>Simulate guest reply</b>. These test aids are not part of the case.</div>}
      {readerProvider() === "mock" && <div className="banner warn"><b>MOCK reader is on (READER_PROVIDER=mock).</b> Replies are read by crude keyword rules, not the AI. For testing only.</div>}
      <UploadForm />
      <details className="card">
        <summary><b>Test spreadsheets</b> (download, then upload above)</summary>
        <p className="mute">Valid files should be accepted and can be run end to end. Invalid files must be rejected, with the host told what is wrong and nothing sent to any guest. Tick &quot;Demo mode&quot; to run them without sending real email.</p>
        <h2>Valid (should be accepted)</h2>
        <ul>{VALID.map((f) => <li key={f}><a href={`/samples/${f}`}>{f}</a> <small className="mute">{nice(f)}</small></li>)}</ul>
        <h2>Invalid (must be rejected)</h2>
        <ul>{INVALID.map((f) => <li key={f}><a href={`/samples/${f}`}>{f}</a> <small className="mute">{nice(f)}</small></li>)}</ul>
        <p className="mute"><a href="https://github.com/namratha072004/basil-brass-headcount-agent/blob/main/samples/README.md">What each file should do</a></p>
      </details>
    </>
  );
}

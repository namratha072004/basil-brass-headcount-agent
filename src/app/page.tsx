import { cookies } from "next/headers";
import UploadForm from "./UploadForm";
import { getDb } from "@/lib/db";
import { emailMode } from "@/lib/email";
import { readerProvider } from "@/lib/reader";
import ModeBadge from "@/components/ModeBadge";
import { fmtDT, hostTz } from "@/lib/tz";

export const dynamic = "force-dynamic";
const VALID = ["valid_01_original_template_1_guest.xlsx", "valid_02_dinner_10_guests_2_vips_tight_capacity.xlsx", "valid_03_other_timing_gap20_window60_with_caterer_email.xlsx", "valid_04_boundary_capacity_exactly_2_seats_per_vip.xlsx", "valid_05_boundary_120_guests_window_120.xlsx", "valid_06_window_over_120_minutes_warning_only.xlsx", "valid_07_vip_values_mixed_case_and_blank.xlsx"];
const INVALID = ["invalid_01_missing_guests_sheet.xlsx", "invalid_02_missing_event_sheet.xlsx", "invalid_03_empty_guest_list.xlsx", "invalid_04_one_guest_has_no_email.xlsx", "invalid_05_host_email_empty.xlsx", "invalid_06_duplicate_guest_id_and_email.xlsx", "invalid_07_vip_value_is_maybe.xlsx", "invalid_08_capacity_is_text.xlsx", "invalid_09_capacity_is_zero.xlsx", "invalid_10_window_shorter_than_gap.xlsx", "invalid_11_capacity_smaller_than_2_seats_per_vip.xlsx", "invalid_12_guest_email_not_an_email.xlsx", "invalid_13_two_event_rows.xlsx", "invalid_14_not_an_excel_file.xlsx"];
const nice = (f: string) => f.replace(".xlsx", "").split("_").slice(2).join(" ");
const STATUS: Record<string, [string, string]> = { running: ["Window open", "info"], closed: ["Awaiting approval", "brass"], approved: ["Approved and sent", "success"], stopped: ["Stopped", "neutral"], superseded: ["Replaced", "neutral"] };

export default async function Home() {
  const mode = emailMode(); const tz = await hostTz();
  let mine: string[] = []; try { mine = JSON.parse((await cookies()).get("my_events")?.value ?? "[]"); } catch { mine = []; }
  const sql = await getDb();
  const evs = mine.length ? (await Promise.all(mine.map((t) => sql.query<any>("select event_id, event_name, status, dashboard_token, email_mode, started_at, closes_at from events where dashboard_token = $1", [t])))).flat() : [];
  return (
    <>
      <section className="hero" aria-labelledby="h-hero">
        <p className="eyebrow">Basil &amp; Brass Events</p>
        <h1 id="h-hero">The right headcount, before the caterer asks.</h1>
        <p className="lead">Upload one Excel file. The agent invites every guest, chases the ones who stay quiet, reads their replies, fills the seats and gives you one number to approve.</p>
        <a className="btn big" href="#start">Let&apos;s get started</a>
        <div className="steps" aria-label="How it works">
          <div><b>1. Upload</b>One Excel file with your guests and your event rules. Nothing else to set up.</div>
          <div><b>2. The agent works</b>Invites, at most two reminders, one clarifying email, seats with VIPs first.</div>
          <div><b>3. You approve</b>You get the final list. The caterer gets one email, with the total only, after you say yes.</div>
        </div>
      </section>
      <section id="start" aria-labelledby="h-new">
      <h1 id="h-new" style={{ fontSize: 28 }}>New event</h1>
      <p className="mute" style={{ maxWidth: 760 }}>Upload the guest list for one event. The upload starts everything: every guest is invited, silent guests are reminded, replies are read, seats are allocated, and when the window closes you get the final headcount to check and approve.</p>
      {mode === "dry_run" && <div className="banner info"><b>Dry run.</b><span>Emails are written to the Mailbox. None are sent.</span></div>}
      {mode === "live" && <div className="banner bad"><b>Live.</b><span>Real emails are sent from the agency Gmail to every address in your file. You will confirm once before they go out. Tick &quot;Demo mode&quot; to send nothing.</span></div>}
      {readerProvider() === "mock" && <div className="banner warn"><b>Mock reader.</b><span>Replies are read by keyword rules, not the AI. Testing only.</span></div>}
      <UploadForm live={mode === "live"} />
      </section>

      <section aria-labelledby="h-mine"><h2 id="h-mine">Your events</h2>
        {evs.length === 0 ? <p className="card mute">No events yet. Upload a file above and it appears here.</p> : <div className="row">{evs.map((e) => { const [label, tone] = STATUS[e.status] ?? [e.status, "neutral"]; return (
          <a key={e.dashboard_token} className="card eventcard" href={`/e/${e.dashboard_token}`} style={{ margin: 0 }}><div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}><span className="chip neutral">[{e.event_id}]</span><ModeBadge mode={e.email_mode} /></div><h3 style={{ marginTop: 8 }}>{e.event_name}</h3><span className={`chip ${tone}`}>{label}</span><p className="small mute" style={{ marginBottom: 0 }}>Started {fmtDT(e.started_at, tz)}</p></a>); })}</div>}
        <p className="small mute">This list shows only events uploaded from this browser. Every event has its own private link.</p>
      </section>

      <details className="card"><summary><b>Test spreadsheets</b> (download, then upload above)</summary>
        <p className="mute">Valid files are accepted and can be run end to end. Invalid files are rejected: you are told what is wrong and nothing is sent to any guest. Tick &quot;Demo mode&quot; to run them without real email.</p>
        <div className="grid2"><div><h3>Valid (accepted)</h3><ul>{VALID.map((f) => <li key={f}><a href={`/samples/${f}`}>{f}</a> <small className="mute">{nice(f)}</small></li>)}</ul></div>
          <div><h3>Invalid (rejected)</h3><ul>{INVALID.map((f) => <li key={f}><a href={`/samples/${f}`}>{f}</a> <small className="mute">{nice(f)}</small></li>)}</ul></div></div>
        <p className="small mute">Each file&apos;s expected outcome is listed in samples/README.md in the repository.</p>
      </details>
    </>
  );
}

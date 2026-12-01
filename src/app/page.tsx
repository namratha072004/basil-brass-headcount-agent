import UploadForm from "./UploadForm";
import { emailMode } from "@/lib/email";
import { readerProvider } from "@/lib/reader";
import ModeBadge from "@/components/ModeBadge";
import { allowMultiEventFile } from "@/lib/config";
import { getDb } from "@/lib/db";
import { loadMyEvents, myTokens } from "@/lib/engine/myEvents";
import { fmtDT, hostTz } from "@/lib/tz";
import Greeting from "./Greeting";
import Reveal from "./Reveal";

export const dynamic = "force-dynamic";
const VALID = ["valid_01_original_template_1_guest.xlsx", "valid_02_dinner_10_guests_2_vips_tight_capacity.xlsx", "valid_03_other_timing_gap20_window60_with_caterer_email.xlsx", "valid_04_boundary_capacity_exactly_2_seats_per_vip.xlsx", "valid_05_boundary_120_guests_window_120.xlsx", "valid_06_window_over_120_minutes_warning_only.xlsx", "valid_07_vip_values_mixed_case_and_blank.xlsx"];
const INVALID = ["invalid_01_missing_guests_sheet.xlsx", "invalid_02_missing_event_sheet.xlsx", "invalid_03_empty_guest_list.xlsx", "invalid_04_one_guest_has_no_email.xlsx", "invalid_05_host_email_empty.xlsx", "invalid_06_duplicate_guest_id_and_email.xlsx", "invalid_07_vip_value_is_maybe.xlsx", "invalid_08_capacity_is_text.xlsx", "invalid_09_capacity_is_zero.xlsx", "invalid_10_window_shorter_than_gap.xlsx", "invalid_11_capacity_smaller_than_2_seats_per_vip.xlsx", "invalid_12_guest_email_not_an_email.xlsx", "invalid_13_two_event_rows.xlsx", "invalid_14_not_an_excel_file.xlsx"];
const nice = (f: string) => f.replace(".xlsx", "").split("_").slice(2).join(" ");

export default async function Home() {
  const mode = emailMode(); const multi = allowMultiEventFile();
  const tz = await hostTz(); let recent: Awaited<ReturnType<typeof loadMyEvents>> = []; try { recent = (await loadMyEvents(await getDb(), (await myTokens()).slice(0, 4))); } catch { recent = []; }
  return (
    <>
      <section className="screen hero" aria-labelledby="h-hero">
        <Reveal>
          <p className="eyebrow"><Greeting />. Welcome to Basil &amp; Brass Events.</p>
          <h1 id="h-hero">The right headcount, before the caterer asks.</h1>
          <p className="lead">Tell us who is coming to your dinner or offsite. We handle the invitations, the reminders and the replies, and give you one number to hand the caterer.</p>
          <a className="btn big" href="#how">Let&apos;s get started</a>
        </Reveal>
        <a className="scrollcue" href="#how" aria-label="Scroll down">↓</a>
      </section>

      <section id="how" className="screen" aria-labelledby="h-how">
        <Reveal><h2 id="h-how" className="big2">How it works</h2></Reveal>
        <div className="steps">
          <Reveal delay={0}><div><i className="stepno">1</i><b>You upload your Excel file</b>Your guest list and your event: venue capacity, reminder gap and RSVP window. One file is one event.{multi ? " This server also accepts several events in one file." : ""}</div></Reveal>
          <Reveal delay={150}><div><i className="stepno">2</i><b>We do the chasing</b>Every guest is invited. Silent guests get at most two reminders. Replies in plain words are read, and seats are filled with VIPs first.</div></Reveal>
          <Reveal delay={300}><div><i className="stepno">3</i><b>You approve</b>You get the final list. The caterer gets one email, with the total only, after you say yes.</div></Reveal>
        </div>
        <Reveal delay={450}><a className="btn big" href="#start">Upload your file</a></Reveal>
      </section>

      <section id="start" className="screen" aria-labelledby="h-new">
      <Reveal>
      <h2 id="h-new" className="big2">Upload your guest list</h2>
      <p className="mute" style={{ maxWidth: 760 }}>Upload the guest list for your event ({multi ? "one file is one event; this server also accepts several events in one file" : "one file is one event"}). The upload starts everything: every guest is invited, silent guests are reminded, replies are read, seats are allocated, and when the window closes you get the final headcount to check and approve.</p>
      {mode === "live"
        ? <div className="banner bad"><b>Live.</b><span>Real emails are sent from the agency Gmail, only to addresses on the allowed list (anything else is blocked and shown to the host). You will see how many emails go out and confirm once. Tick &quot;Demo mode&quot; to send nothing.</span></div>
        : <div className="banner info"><b>Demo mode.</b><span>Emails are written to the Emails tab. None are sent.</span></div>}
      {readerProvider() === "mock" && <div className="banner warn"><b>Mock reader.</b><span>Replies are read by keyword rules, not the AI. Testing only.</span></div>}
      <UploadForm live={mode === "live"} />
      </Reveal>
      </section>

      

      {recent.length > 0 && (
        <section aria-labelledby="h-recent"><h2 id="h-recent">Recent events <a className="small" href="/events" style={{ marginLeft: 8 }}>View all</a></h2>
          <div className="row">{recent.map((e) => <a key={e.dashboard_token} className="card eventcard" href={`/e/${e.dashboard_token}`} style={{ margin: 0 }}><b>{e.event_name}</b><div className="small mute"><span className="num">{e.event_id}</span> · {e.status === "running" ? "Running" : e.status === "approved" ? "Approved" : "Closed"}</div><div className="small mute">{e.seats} / {e.venue_capacity} seats · {fmtDT(e.started_at, tz)}</div></a>)}</div></section>)}

      <details className="card"><summary><b>Test spreadsheets</b> (download, then upload above)</summary>
        <p className="mute">Valid files are accepted and can be run end to end. Invalid files are rejected: you are told what is wrong and nothing is sent to any guest. Tick &quot;Demo mode&quot; to run them without real email.</p>
        <div className="grid2"><div><h3>Valid (accepted)</h3><ul>{(multi ? [...VALID, "valid_08_two_events_in_one_file.xlsx"] : VALID).map((f) => <li key={f}><a href={`/samples/${f}`}>{f}</a> <small className="mute">{nice(f)}</small></li>)}</ul></div>
          <div><h3>Invalid (rejected)</h3><ul>{(multi ? INVALID : [...INVALID, "invalid_15_two_events_in_one_file_when_multi_event_is_off.xlsx"]).map((f) => <li key={f}><a href={`/samples/${f}`}>{f}</a> <small className="mute">{nice(f)}</small></li>)}</ul></div></div>
        <p className="small mute">Each file&apos;s expected outcome is listed in samples/README.md in the repository.</p>
      </details>
    </>
  );
}

import UploadForm from "./UploadForm";
import { emailMode } from "@/lib/email";
import { readerProvider } from "@/lib/reader";

export const dynamic = "force-dynamic";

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
    </>
  );
}

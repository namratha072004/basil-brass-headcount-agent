import { getDb } from "@/lib/db";
import ModeBadge from "@/components/ModeBadge";
import { loadMyEvents, myTokens } from "@/lib/engine/myEvents";
import { fmtDT, hostTz } from "@/lib/tz";
import { cancelEventAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "All events: Basil & Brass" };
const STATUS: Record<string, [string, string]> = { running: ["Running", "info"], closed: ["Awaiting approval", "brass"], approved: ["Approved and sent", "success"], stopped: ["Stopped", "neutral"], superseded: ["Replaced", "neutral"] };

/** Every event uploaded from this browser. No sign-in exists, so the list is kept per browser: nobody can browse other hosts' events. */
export default async function Events({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = "all" } = await searchParams; const tz = await hostTz();
  const sql = await getDb(); const all = await loadMyEvents(sql, await myTokens());
  const f = { all: () => true, running: (e: any) => e.status === "running", closed: (e: any) => e.status !== "running" } as Record<string, (e: any) => boolean>;
  const evs = all.filter(f[status] ?? f.all!);
  const tab = (k: string, label: string) => <a href={`/events?status=${k}`} aria-current={(f[status] ? status : "all") === k ? "page" : undefined}>{label} ({all.filter(f[k]!).length})</a>;
  return (
    <>
      <h1>All events</h1>
      <p className="mute" style={{ maxWidth: 720 }}>Every guest list you have uploaded from this browser. Open one to see its guests, alerts, emails and settings.</p>
      <p><a className="btn" href="/#start">Upload a guest list</a></p>
      <nav className="table-filters" aria-label="Filter events" data-testid="event-filters">{tab("all", "All")}{tab("running", "Running")}{tab("closed", "Closed")}</nav>
      {evs.length === 0 ? <p className="card mute">{all.length === 0 ? "No events yet. Upload a guest list and your events will appear here." : "No events in this view."}</p> : (
        <div className="card" style={{ padding: 0 }}><div className="tablewrap" tabIndex={0} role="region" aria-label="Events, scrollable"><table data-testid="events-table">
          <thead><tr><th>Event</th><th>Status</th><th>Guests</th><th>Headcount</th><th>Uploaded</th><th>Window closes</th><th>Settings</th></tr></thead>
          <tbody>{evs.map((e) => { const [label, tone] = STATUS[e.status] ?? [e.status, "neutral"]; return (
            <tr key={e.dashboard_token}>
              <td><a href={`/e/${e.dashboard_token}`}><b>{e.event_name}</b></a><div className="small mute"><span className="num">{e.event_id}</span> <ModeBadge mode={e.email_mode} /></div></td>
              <td><span className={`chip ${tone}`}>{label}</span></td><td className="num">{e.guests}</td><td className="num">{e.seats} / {e.venue_capacity}</td>
              <td className="small">{fmtDT(e.started_at, tz)}</td><td className="small">{fmtDT(e.closes_at, tz)}</td><td>{["running", "closed"].includes(e.status) ? <form action={cancelEventAction}><input type="hidden" name="token" value={e.dashboard_token} /><button className="sec" data-testid="cancel-event" aria-label={`Cancel ${e.event_id}`}>Cancel event</button></form> : <span className="small mute">None</span>}</td></tr>); })}</tbody></table></div></div>)}
      <p className="small mute">The headcount is seats given so far out of the venue capacity. Every event also has its own private link.</p>
    </>
  );
}

import { cookies } from "next/headers";
import { getDb } from "@/lib/db";
import ModeBadge from "@/components/ModeBadge";
import { fmtDT, hostTz } from "@/lib/tz";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your events: Basil & Brass" };
const STATUS: Record<string, [string, string]> = { running: ["Window open", "info"], closed: ["Awaiting approval", "brass"], approved: ["Approved and sent", "success"], stopped: ["Stopped", "neutral"], superseded: ["Replaced", "neutral"] };

/** Every event uploaded from this browser. No sign-in exists, so the list is kept per browser: nobody can browse other hosts' events. */
export default async function Events() {
  const tz = await hostTz();
  let mine: string[] = []; try { mine = JSON.parse((await cookies()).get("my_events")?.value ?? "[]"); } catch { mine = []; }
  const sql = await getDb();
  const evs = mine.length ? (await Promise.all(mine.map((t) => sql.query<any>("select event_id, event_name, status, dashboard_token, email_mode, started_at, closes_at, venue_capacity from events where dashboard_token = $1", [t])))).flat() : [];
  return (
    <>
      <h1>Your events</h1>
      <p className="mute" style={{ maxWidth: 720 }}>Every event you have uploaded from this browser. Open one to see its guests, alerts, emails and settings. Upload another file whenever you like; each upload starts its own events.</p>
      <p><a className="btn" href="/#start">Upload a guest list</a></p>
      {evs.length === 0 ? <p className="card mute">No events yet. Upload a guest list and your events will appear here.</p> : (
        <div className="row">{evs.map((e) => { const [label, tone] = STATUS[e.status] ?? [e.status, "neutral"]; return (
          <a key={e.dashboard_token} className="card eventcard" href={`/e/${e.dashboard_token}`} style={{ margin: 0 }}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}><span className="chip neutral">[{e.event_id}]</span><ModeBadge mode={e.email_mode} /></div>
            <h2 style={{ marginTop: 8 }}>{e.event_name}</h2><span className={`chip ${tone}`}>{label}</span>
            <p className="small mute" style={{ marginBottom: 0 }}>Capacity {e.venue_capacity} · started {fmtDT(e.started_at, tz)}</p></a>); })}</div>)}
      <p className="small mute">This list shows only events uploaded from this browser. Every event also has its own private link.</p>
    </>
  );
}

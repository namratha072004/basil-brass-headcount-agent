import { getDb } from "@/lib/db";
import { loadAttention } from "@/lib/engine/attention";
import { loadMyEvents, myTokens } from "@/lib/engine/myEvents";
import { fmtDT, hostTz } from "@/lib/tz";

export const dynamic = "force-dynamic";
export const metadata = { title: "Needs attention: Basil & Brass" };

/** Across the events of this browser: what needs the host. No guest email addresses are shown. */
export default async function Attention() {
  const tz = await hostTz(); const sql = await getDb(); const evs = await loadMyEvents(sql, await myTokens());
  const pks = evs.map((e) => e.id); const by = new Map(evs.map((e) => [e.id, e]));
  const { escalations: esc, review, mail, extras } = await loadAttention(sql, pks);
  const link = (pk: string, tab = "alerts") => `/e/${by.get(pk)!.dashboard_token}?tab=${tab}`; const name = (pk: string) => by.get(pk)!.event_id;
  const decisions = esc.length + review.length + extras.length;
  return (
    <>
      <h1>Needs attention</h1>
      <p className="mute" style={{ maxWidth: 720 }}>Across the events you uploaded from this browser: silent VIPs, replies that need your decision, and emails that could not be sent.</p>
      <section className="card" aria-labelledby="h-dec"><h2 id="h-dec">Events needing a decision <span className="chip neutral">{decisions}</span></h2>
        {decisions === 0 ? <p className="mute" style={{ margin: 0 }}>No silent VIPs, unclear replies or extra-guest requests right now.</p> : <ul style={{ margin: 0 }}>
          {esc.map((x: any, i: number) => <li key={`e${i}`}><span className="chip danger">ESCALATION</span> <b>{name(x.event_pk)}</b> · {x.guest_id} {x.name} did not reply. <a href={link(x.event_pk)}>Open</a></li>)}
          {extras.map((x: any, i: number) => <li key={`x${i}`}><span className="chip warning">Host decision</span> <b>{name(x.event_pk)}</b> · {x.guest_id} {x.name} asked for {x.vip_extra_plus_ones} extra guest{x.vip_extra_plus_ones > 1 ? "s" : ""}. <a href={link(x.event_pk)}>Open</a></li>)}
          {review.map((x: any, i: number) => <li key={`r${i}`}><span className="chip warning">Needs review</span> <b>{name(x.event_pk)}</b> · {x.guest_id ? `${x.guest_id}: ` : ""}{x.reason}. <a href={link(x.event_pk)}>Open</a></li>)}</ul>}</section>
      <section className="card" aria-labelledby="h-mail"><h2 id="h-mail">Emails that failed or were blocked <span className="chip neutral">{mail.length}</span></h2>
        {mail.length === 0 ? <p className="mute" style={{ margin: 0 }}>Every email was sent or is waiting to be sent.</p> : <div className="tablewrap" tabIndex={0} role="region" aria-label="Failed and blocked emails, scrollable"><table><thead><tr><th>Event</th><th>Type</th><th>Status</th><th>Why</th><th>When</th></tr></thead>
          <tbody>{mail.map((m: any, i: number) => <tr key={i}><td><a href={link(m.event_pk, "emails&kind=error")}>{name(m.event_pk)}</a></td><td>{m.kind}</td><td><span className={`chip ${m.status === "blocked" ? "warning" : "danger"}`}>{m.status === "blocked" ? "BLOCKED" : "FAILED"}</span></td><td className="small">{m.error || "–"}</td><td className="small">{fmtDT(m.created_at, tz)}</td></tr>)}</tbody></table></div>}</section>
      <p className="small mute">A rejected upload is shown on the upload page the moment it is rejected; nothing is stored for it, so there is nothing to list here.</p>
    </>
  );
}

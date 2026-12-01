import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { loadDashboard } from "@/lib/engine/dashboard";
import { eventByToken } from "@/lib/engine/host";
import { fmtDT, hostTz } from "@/lib/tz";
import { readerProvider } from "@/lib/reader";
import { MAX_CLARIFY, MAX_REMINDERS, REPLY_STATUS_TO_LABEL } from "@/lib/config";
import AutoTick from "./AutoTick";
import { actualAction, holdAction, resolveEscalationAction, resolveReviewAction, simulateAction, stopAction, tickAction } from "./actions";

export const dynamic = "force-dynamic";
const linkify = (t: string) => t.split(/(https?:\/\/\S+)/).map((p, i) => (/^https?:\/\//.test(p) ? <a key={i} href={p}>{p}</a> : p));
const DIET: Record<string, string> = { veg: "Veg", non_veg: "Non-veg", jain: "Jain", not_stated: "Not stated" };

export default async function Dash({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { token } = await params; const { tab = "overview" } = await searchParams;
  const tz = await hostTz();
  const fmt = (d: Date | string) => fmtDT(d, tz);
  const sql = await getDb();
  const ev = await eventByToken(sql, token);
  if (!ev) notFound();
  const d = await loadDashboard(sql, ev, new Date());
  const dry = ev.email_mode === "dry_run";
  const openEsc = d.escalations.filter((e: any) => !e.resolved_at);
  const openReview = d.review.filter((r: any) => r.status === "open");
  const finalMail = d.mailbox.find((m: any) => m.kind === "final_headcount");
  const approvalLink = finalMail ? /https?:\/\/\S+\/approve\?t=\S+/.exec(finalMail.body)?.[0] : null;
  const T = (t: string, label: string) => <a href={`?tab=${t}`} className={tab === t ? "on" : ""}>{label}</a>;

  return (
    <>
      <AutoTick token={token} active={ev.status === "running"} />
      <h1>[{ev.event_id}] {ev.event_name} <span className="pill">{ev.status}</span></h1>
      <p className="mute">Host: {ev.host_email} · capacity {ev.venue_capacity} · gap {ev.reminder_gap_minutes} min · window {ev.rsvp_window_minutes} min · times shown in your time zone ({tz}) · this page refreshes by itself. Keep this link private: it is your dashboard.</p>
      {!dry && <div className="banner bad"><b>LIVE mode.</b> Real emails are being sent from the owner&apos;s Gmail to the addresses in your file. Guest replies are read from that inbox (checked every 20 s while this page is open). Mailbox shows what was sent.</div>}
      {dry && <div className="banner info"><b>dry_run mode.</b> No real email leaves the system. The Mailbox tab shows every email. Simulate guest reply and Tick now are test aids, not part of the case.</div>}
      {readerProvider() === "mock" && <div className="banner warn"><b>MOCK reader on:</b> keyword rules, not the AI. Testing only.</div>}
      {(ev.warnings as string[]).map((w, i) => <div key={i} className="banner warn">{w}</div>)}
      {openEsc.length > 0 && <div className="banner bad" role="alert"><b>Open VIP escalation:</b> {openEsc.map((e: any) => e.guest_id).join(", ")} did not give a clear answer. Not counted in the headcount; their seats were released. This is your call. You must tick an acknowledgement before you can approve.</div>}
      {openReview.length > 0 && <div className="banner warn"><b>{openReview.length} item(s) need your review</b> (shown below). Nothing was decided for them.</div>}

      <div className="tabs card" style={{ padding: "10px 16px" }}>{T("overview", "Overview")} {T("mailbox", `Mailbox (${d.mailbox.length})`)} {T("log", "Log")}</div>

      {tab === "mailbox" && (
        <div className="card"><h2>Mailbox</h2><p className="mute">Every email the system sent or queued for this event{dry ? " (dry_run: nothing left the system)" : ""}. Newest at the bottom.</p>
          {d.mailbox.map((m: any) => (
            <details key={m.id}><summary><b>{m.subject}</b> <span className="pill">{m.kind}</span> <span className="pill">{m.status}</span> <small>to {m.to_address}{m.guest_id ? ` (${m.guest_id})` : ""} · {fmt(m.created_at)}</small></summary><pre>{linkify(m.body)}</pre></details>
          ))}</div>
      )}
      {tab === "log" && (
        <div className="card"><h2>Log (latest 60)</h2><table><tbody>{d.audit.map((a: any) => <tr key={a.id}><td>{fmt(a.at)}</td><td><span className="pill">{a.level}</span></td><td>{a.type}</td><td>{a.message}</td></tr>)}</tbody></table></div>
      )}

      {tab === "overview" && (<>
        <div className="card"><h2>Progress</h2>
          <div className="row">
            <div className="stat"><b>{d.counts.replied}/{d.counts.guests}</b>clear replies</div>
            <div className="stat"><b>{d.counts.unclear}</b>unclear (clarified once)</div>
            <div className="stat"><b>{d.counts.silent}</b>no reply yet</div>
            <div className="stat"><b>{d.counts.waitlisted}</b>waitlisted</div>
            <div className="stat"><b>{openReview.length}</b>need your review</div>
          </div>
          <p><b>Timeline.</b> Started {fmt(ev.started_at)}. Reminders at {d.reminders.length ? [...new Set<string>(d.reminders.map((r: any) => fmt(r.due_at)))].join(" and ") : "none before close"} (max 2, only guests who have not replied). Window closes <b>{fmt(ev.closes_at)}</b>{ev.closed_at ? `; closed ${fmt(ev.closed_at)}` : ""}.
            {" "}Clock now: {fmt(d.eff)}{dry && ev.clock_offset_seconds ? ` (virtual +${Math.round(ev.clock_offset_seconds / 60)} min)` : ""}. {d.nextDue ? <>Next timer: {fmt(d.nextDue)}.</> : "No timers left."}</p>
          {dry && ev.status === "running" && (
            <form action={tickAction} className="row" style={{ alignItems: "end" }}>
              <input type="hidden" name="token" value={token} />
              <button name="advance" value="">Tick now</button>
              <button name="advance" value="1" className="sec">+1 min and tick</button>
              <button name="advance" value={String(ev.reminder_gap_minutes)} className="sec">+{ev.reminder_gap_minutes} min (one gap) and tick</button>
              <button name="advance" value="next" className="sec">Jump to next timer</button>
            </form>)}
        </div>

        <div className="card"><h2>Guests</h2>
          <table><thead><tr><th>ID</th><th>Name</th><th>Status</th><th>Seats</th><th>Plus-ones</th><th>Diets (seated)</th><th>Mails</th><th>Reply and what was understood</th></tr></thead><tbody>
            {d.rows.map((g: any) => {
              const ppl = (g.people ?? []).slice(0, g.seats_given);
              return (<tr key={g.id}>
                <td>{g.guest_id} {g.vip && <span className="pill vip">VIP</span>}</td><td>{g.name}</td>
                <td><span className={`pill ${g.seat_status}`}>{g.seat_status}</span><br /><small>{g.reply_status === "unclear" ? "unclear after clarify" : g.reply_status}{g.vip_extra_plus_ones ? ` · +${g.vip_extra_plus_ones} extra plus-one: host's call` : ""}{g.waitlisted_plus_ones ? ` · ${g.waitlisted_plus_ones} plus-one waitlisted` : ""}</small></td>
                <td>{g.seats_given}</td>
                <td>{g.reply_status === "coming" ? (g.plus_ones_stated ? g.plus_ones : <i>not stated (0)</i>) : "–"}</td>
                <td>{ppl.length ? ppl.map((p: any, i: number) => <div key={i}>{DIET[p.diet]}{p.allergy ? ` · allergy: ${p.allergy}` : ""}</div>) : "–"}</td>
                <td><small>reminders {g.reminders_sent}/{MAX_REMINDERS} · clarify {g.clarify_sent}/{MAX_CLARIFY}</small></td>
                <td>{(d.replyCounts.get(g.id) ?? 0) > 0 ? <a href={`/e/${token}/g/${g.guest_id}`}>{d.replyCounts.get(g.id)} repl{d.replyCounts.get(g.id) === 1 ? "y" : "ies"}</a> : <small>none</small>}</td>
              </tr>);
            })}</tbody></table>
          <p className="mute">Status labels: unclear after one clarifying email shows {REPLY_STATUS_TO_LABEL.unclear}; asked to be left alone shows {REPLY_STATUS_TO_LABEL.opted_out} (decision O8).</p>
        </div>

        {dry && ev.status === "running" && (
          <div className="card"><h2>Simulate guest reply <small>(dry_run test aid, not part of the case)</small></h2>
            <form action={simulateAction}><input type="hidden" name="token" value={token} />
              <label>Guest</label><select name="guest">{d.rows.map((g: any) => <option key={g.id} value={g.id}>{g.guest_id} · {g.name}{g.vip ? " (VIP)" : ""}</option>)}</select>
              <label>Their reply, in their own words</label><textarea name="text" rows={3} placeholder="e.g. will bring my wife, both Jain, she is allergic to peanuts" required />
              <p><button>Send reply</button></p></form></div>)}

        <div className="card"><h2>Final headcount {ev.status === "running" ? "(preview: what it would be if the window closed now)" : ""}</h2>
          <pre>{d.tally.lines.join("\n")}</pre>
          <p><b>Total headcount (including plus-ones): {d.tally.total}</b> of {ev.venue_capacity} seats · Veg {d.tally.diets.veg} · Non-veg {d.tally.diets.non_veg} · Jain {d.tally.diets.jain} · Not stated {d.tally.diets.not_stated}{d.tally.allergies.map((a) => ` · Allergy (${a.text}) ${a.count}`)}</p>
          {d.tally.vipExtraFlags.map((f) => <div key={f.guestId} className="banner warn">{f.guestId}: VIP named {f.extra} more plus-one(s) than the seat we hold. Your call.</div>)}
          {ev.status === "running" && <p className="mute">The Final headcount email and the approval link are sent to {ev.host_email} when the window closes.</p>}
          {ev.status === "closed" && (<div className={`banner ${openEsc.length ? "bad" : "info"}`}>
            <b>Waiting for your approval.</b> {openEsc.length > 0 && <>There is an <b>open VIP escalation</b> ({openEsc.map((e: any) => e.guest_id).join(", ")}). </>}
            Nothing has gone to the caterer. Use the single-use approval link in the <b>[{ev.event_id}] Final headcount</b> email{approvalLink && dry && <> (dry_run: <a href={approvalLink}>open the approval page</a>)</>}.
            {d.approval?.held && <> <b>On hold</b>{d.approval.hold_note ? `: ${d.approval.hold_note}` : ""}.</>}
            <form action={holdAction} style={{ marginTop: 8 }}><input type="hidden" name="token" value={token} /><input type="hidden" name="held" value={d.approval?.held ? "0" : "1"} /><input name="note" placeholder="Hold note (optional)" style={{ maxWidth: 260, marginRight: 8 }} /><button className="sec">{d.approval?.held ? "Release hold" : "Hold (do not send to the caterer)"}</button></form>
          </div>)}
          {ev.status === "approved" && <div className="banner ok"><b>Approved.</b> One email with the total headcount ({d.approval?.total_sent}) {d.approval?.caterer_sent_at ? "was sent to the caterer" : "is queued for the caterer"}.</div>}
        </div>

        {d.escalations.length > 0 && (<div className="card"><h2>VIP escalations</h2><table><tbody>{d.escalations.map((e: any) => (
          <tr key={e.id}><td>{e.guest_id}</td><td>{e.resolved_at ? <>handled: {e.note}</> : <b>open</b>}</td><td>{!e.resolved_at && (
            <form action={resolveEscalationAction} className="row"><input type="hidden" name="token" value={token} /><input type="hidden" name="guest" value={e.guest_pk} /><input name="note" placeholder="What you decided" /><button className="sec">Mark handled</button></form>)}</td></tr>))}</tbody></table></div>)}

        <div className="card"><h2>Needs your review</h2>
          {d.review.length === 0 ? <p className="mute">Nothing. Unclear replies, bounces, auto-replies, unknown senders and changed answers would be listed here, never decided silently.</p> : (
            <table><thead><tr><th>Guest</th><th>Why</th><th>Detail</th><th></th></tr></thead><tbody>{d.review.map((r: any) => (
              <tr key={r.id}><td>{r.guest_id ?? "–"}</td><td>{r.reason}{r.status === "resolved" && <><br /><small>resolved: {r.resolution}</small></>}</td><td><small>{r.detail}</small>{r.reply_id && r.guest_id && <><br /><a href={`/e/${token}/g/${r.guest_id}`}>see reply</a></>}</td>
                <td>{r.status === "open" && <form action={resolveReviewAction}><input type="hidden" name="token" value={token} /><input type="hidden" name="id" value={r.id} /><input name="resolution" placeholder="Your decision" /><button className="sec">Resolve</button></form>}</td></tr>))}</tbody></table>)}
        </div>

        {d.late.length > 0 && (<div className="card"><h2>Replies not counted (late, or from guests who already declined)</h2><table><tbody>{d.late.map((r: any) => <tr key={r.id}><td>{r.guest_id}</td><td><span className="pill">{r.kind}</span></td><td>{fmt(r.received_at)}</td><td><small>{String(r.body).slice(0, 200)}</small></td></tr>)}</tbody></table></div>)}

        <div className="card"><h2>After the event: actual attendance <small>(optional, lets us measure accuracy)</small></h2>
          <form action={actualAction} className="row" style={{ alignItems: "end" }}><input type="hidden" name="token" value={token} />
            <div><label>People who actually came</label><input name="actual" defaultValue={ev.actual_attendance ?? ""} inputMode="numeric" /></div><div><button>Save</button></div></form>
          {ev.actual_attendance != null && <p>Reported total {d.tally.total} vs actual {ev.actual_attendance}: error {d.tally.total - ev.actual_attendance}.</p>}
          {ev.status === "running" && <form action={stopAction} style={{ marginTop: 10 }}><input type="hidden" name="token" value={token} /><button className="bad">Stop this event (cancels timers, no email sent about it)</button></form>}
        </div>
      </>)}
    </>
  );
}

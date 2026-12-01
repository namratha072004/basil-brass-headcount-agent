import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { loadDashboard } from "@/lib/engine/dashboard";
import { eventByToken } from "@/lib/engine/host";
import { readerProvider } from "@/lib/reader";
import { MAX_CLARIFY, MAX_REMINDERS } from "@/lib/config";
import { fmtDT, fmtT, hostTz } from "@/lib/tz";
import { timelineMarks } from "@/lib/logic/timeline";
import { liveState, finalLabel } from "@/lib/logic/guestState";
import { boardMetrics } from "@/lib/logic/metrics";
import * as T from "@/lib/templates";
import ModeBadge from "@/components/ModeBadge";
import Tile from "@/components/Tile";
import SeatBar from "@/components/SeatBar";
import Funnel from "@/components/Funnel";
import TimelineBar from "@/components/TimelineBar";
import GuestTable, { type GuestRow } from "@/components/GuestTable";
import CopyButton from "@/components/CopyButton";
import SimulateForm from "@/components/SimulateForm";
import AutoRefresh from "@/components/AutoRefresh";
import { actualAction, holdAction, resolveEscalationAction, resolveReviewAction, simulateAction, stopAction, tickAction } from "./actions";

export const dynamic = "force-dynamic";
const linkify = (t: string) => t.split(/(https?:\/\/\S+)/).map((p, i) => (/^https?:\/\//.test(p) ? <a key={i} href={p}>{p}</a> : p));
const DIET: Record<string, string> = { veg: "Veg", non_veg: "Non-veg", jain: "Jain", not_stated: "Not stated" };
const KIND: Record<string, string> = { invite: "Invite", reminder: "Reminder", clarify: "Clarify", waitlist: "Waitlist", waitlist_partial: "Waitlist", seat_confirmed: "Seat confirmed", moved_up: "Moved up", final_headcount: "Final headcount", escalation: "ESCALATION", caterer: "Caterer", validation_error: "Validation error", host_notice: "Host notice" };
const mailChip = (m: any) => (m.kind === "reminder" ? `Reminder ${m.sequence}` : KIND[m.kind] ?? m.kind);

export default async function Dash({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ tab?: string; m?: string }> }) {
  const { token } = await params; const { tab = "board", m: selMail } = await searchParams;
  const tz = await hostTz();
  const fmt = (d: Date | string) => fmtDT(d, tz); const fmtTime = (d: Date | string) => fmtT(d, tz);
  const sql = await getDb();
  const ev = await eventByToken(sql, token);
  if (!ev) notFound();
  const real = new Date();
  const d = await loadDashboard(sql, ev, real);
  const dry = ev.email_mode === "dry_run"; const running = ev.status === "running";
  const startedAt = new Date(ev.started_at);
  const marks = timelineMarks(startedAt, ev.reminder_gap_minutes, ev.rsvp_window_minutes);
  const M = boardMetrics(d.rows, ev.venue_capacity);
  const openEsc = d.escalations.filter((e: any) => !e.resolved_at);
  const openReview = d.review.filter((r: any) => r.status === "open");
  const extras = d.rows.filter((g: any) => g.vip_extra_plus_ones > 0);
  const alertCount = openEsc.length + openReview.length + extras.length;
  const finalMail = d.mailbox.find((x: any) => x.kind === "final_headcount");
  const approvalLink = finalMail ? /https?:\/\/\S+\/approve\?t=\S+/.exec(finalMail.body)?.[0] : null;
  const statusText = running ? "Window open" : ev.status === "approved" ? "Approved and sent" : ev.status === "closed" ? "Awaiting approval" : ev.status === "stopped" ? "Stopped" : "Replaced";
  const statusTone = running ? "info" : ev.status === "approved" ? "success" : ev.status === "closed" ? "brass" : "neutral";
  const hostMails = d.mailbox.filter((x: any) => x.to_address === ev.host_email);
  const withTab = (t: string) => `/e/${token}?tab=${t}`;

  const rows: GuestRow[] = d.rows.map((g: any) => {
    const state = liveState({ vip: g.vip, reply_status: g.reply_status, seat_status: g.seat_status, reminders_sent: g.reminders_sent, windowOpen: running, promoted: d.promoted.has(g.id) });
    const out = d.lastOut.get(g.id) as { kind: string; at: Date } | undefined; const inn = d.lastIn.get(g.id) as Date | undefined;
    const last = inn && (!out || inn > out.at) ? { text: "Reply received", at: inn } : out ? { text: `${KIND[out.kind] ?? out.kind} sent`, at: out.at } : null;
    const nextRem = d.nextByGuest.get(g.id) as Date | undefined;
    const next = !running ? "–" : g.reply_status === "no_reply" ? (nextRem ? `Reminder ${g.reminders_sent + 1} at ${fmtTime(nextRem)}` : `Window closes ${fmtTime(ev.closes_at)}`) : g.reply_status === "unclear" ? `Window closes ${fmtTime(ev.closes_at)}` : "–";
    const flags: string[] = [];
    const rv = d.review.filter((r: any) => r.status === "open" && r.guest_id === g.guest_id);
    if (rv.length) flags.push("Needs review");
    if (g.vip_extra_plus_ones > 0) flags.push("Host call");
    const ppl = (g.people ?? []).slice(0, g.seats_given);
    const diets = ppl.map((p: any) => `${DIET[p.diet]}${p.allergy ? ` (allergy: ${p.allergy})` : ""}`).join(", ");
    return {
      guestId: g.guest_id, name: g.name, vip: g.vip, state, finalLabel: finalLabel(state), seats: g.seats_given,
      plusOnes: g.reply_status === "coming" ? (g.plus_ones_stated ? `${g.plus_ones} plus-one${g.plus_ones === 1 ? "" : "s"}${g.waitlisted_plus_ones ? `, ${g.waitlisted_plus_ones} waitlisted` : ""}` : "plus-ones not stated") : "",
      diets, lastEvent: last ? `${last.text} ${fmtTime(last.at)}` : "–", sortTime: last ? last.at.getTime() : 0,
      reminders: `${g.reminders_sent}/${MAX_REMINDERS}${g.clarify_sent ? ` · clarify ${g.clarify_sent}/${MAX_CLARIFY}` : ""}`, next, flags, needsMe: flags.length > 0 || (g.vip && !running && g.reply_status !== "coming" && g.reply_status !== "declined" && g.reply_status !== "opted_out"),
      href: `/e/${token}/g/${g.guest_id}`,
    };
  });

  const feed = [
    ...d.mailbox.map((x: any) => ({ at: new Date(x.created_at), text: <>Email <b>{mailChip(x)}</b> {x.guest_id ? `to ${x.guest_id}` : "to host/caterer"} <span className="mute">({x.status})</span></> })),
    ...d.inbound.map((x: any) => ({ at: new Date(x.received_at), text: <>Reply received{x.guest_id ? ` from ${x.guest_id}` : ""} <span className="mute">({x.outcome ?? x.kind})</span></> })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 14);

  const Tab = (t: string, label: string, count = 0) => <a href={withTab(t)} aria-current={tab === t ? "page" : undefined}>{label}{count > 0 && <span className="count" aria-label={`${count} open`}>{count}</span>}</a>;
  const finalText = d.tally.lines.join("\n");

  return (
    <>
      <AutoRefresh token={token} active={running} />
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 8 }}>
        <h1 style={{ margin: 0 }}>{ev.event_name}</h1>
        <span className="chip neutral" title="Event ID">[{ev.event_id}]</span><ModeBadge mode={ev.email_mode} /><span className={`chip ${statusTone}`}>{statusText}</span>
      </div>
      <p className="mute small" style={{ margin: "6px 0 0" }}>Host {ev.host_email} · capacity {ev.venue_capacity} · reminder gap {ev.reminder_gap_minutes} min · RSVP window {ev.rsvp_window_minutes} min · times in your time zone ({tz}) · <span className="num">{fmt(real)}</span></p>
      {dry && <div className="banner info"><b>Dry run.</b><span>Emails are written to the Mailbox. None are sent.</span></div>}
      {!dry && <div className="banner bad"><b>Live.</b><span>Real emails are being sent from the agency Gmail. Guest replies are read from that inbox.</span></div>}
      {readerProvider() === "mock" && <div className="banner warn"><b>Mock reader.</b><span>Replies are read by keyword rules, not the AI. Testing only.</span></div>}
      {ev.rsvp_window_minutes > 120 && <div className="banner warn"><b>Long window.</b><span>The window is {ev.rsvp_window_minutes} minutes. The owner expects a result within two hours.</span></div>}
      {openEsc.length > 0 && <div className="banner bad" role="alert"><b>{openEsc.length} VIP{openEsc.length > 1 ? "s have" : " has"} not replied.</b><span>{openEsc.map((e: any) => e.guest_id).join(", ")} {openEsc.length > 1 ? "are" : "is"} not counted and the seats were released. <a href={withTab("alerts")}>See alerts</a></span></div>}

      <nav className="tabs" aria-label="Event sections">{Tab("board", "Board")}{Tab("alerts", "Alerts", alertCount)}{Tab("closeout", "Close out")}{Tab("mailbox", `Mailbox (${d.mailbox.length})`)}{Tab("log", "Log")}</nav>

      {tab === "board" && (<>
        <section className="card" aria-labelledby="h-tl"><h2 id="h-tl">Timeline</h2>
          <TimelineBar marks={marks} fmt={(x) => fmtTime(x)} now={d.eff} startedAt={startedAt} windowMin={ev.rsvp_window_minutes} closed={!running} />
          {dry && running && (
            <form action={tickAction} className="tools" style={{ marginTop: 10 }}>
              <input type="hidden" name="token" value={token} />
              <button name="advance" value="">Tick now</button>
              <button name="advance" value="1" className="sec">+1 min and tick</button>
              <button name="advance" value={String(ev.reminder_gap_minutes)} className="sec">+{ev.reminder_gap_minutes} min (one gap) and tick</button>
              <button name="advance" value="next" className="sec">Jump to next timer</button>
              <span className="small mute">Test mode. Not part of the case.{dry && ev.clock_offset_seconds ? ` Virtual clock +${Math.round(ev.clock_offset_seconds / 60)} min.` : ""}</span>
            </form>)}
        </section>

        <section className="card" aria-labelledby="h-seats"><h2 id="h-seats">Seats</h2>
          <div className="row">
            <Tile value={M.capacity} label="Capacity" /><Tile value={M.reserved} label="Reserved for VIPs (2 each)" /><Tile value={M.confirmed} label="Confirmed (with plus-ones)" />
            <Tile value={M.waitlisted} label="Waitlisted guests" /><Tile value={M.open} label="Open seats" /><Tile value={d.tally.total} label={running ? "Headcount so far" : "Final headcount"} accent />
          </div>
          <div style={{ marginTop: 12 }}><SeatBar vip={M.seg.vip} other={M.seg.other} open={M.seg.open} capacity={M.capacity} /></div>
        </section>

        <section className="card" aria-labelledby="h-fun"><h2 id="h-fun">Replies</h2><Funnel f={M.funnel} /></section>

        <div className="grid2">
          <section className="card" aria-labelledby="h-needs" style={{ margin: 0 }}><h2 id="h-needs">Needs you</h2>
            {alertCount === 0 ? <p className="mute">Nothing needs you right now.</p> : (<ul style={{ margin: 0, paddingLeft: 18 }}>
              {openEsc.map((e: any) => <li key={e.id}><b>VIP {e.guest_id}</b> has not replied. Not counted. <a href={withTab("alerts")}>Open</a></li>)}
              {extras.map((g: any) => <li key={g.id}><b>{g.guest_id}</b> named more than one plus-one. Your call. <a href={withTab("alerts")}>Open</a></li>)}
              {openReview.slice(0, 5).map((r: any) => <li key={r.id}>{r.guest_id ? <b>{r.guest_id}: </b> : ""}{r.reason}. <a href={withTab("alerts")}>Open</a></li>)}
            </ul>)}
          </section>
          <section className="card" aria-labelledby="h-act" style={{ margin: 0 }}><h2 id="h-act">Latest activity</h2>
            {feed.length === 0 ? <p className="mute">No activity yet.</p> : <ul className="feed" tabIndex={0} aria-label="Latest activity, scrollable">{feed.map((f, i) => <li key={i}><span className="small mute num">{fmtTime(f.at)}</span> {f.text}</li>)}</ul>}
          </section>
        </div>

        <section className="card" aria-labelledby="h-guests"><h2 id="h-guests">Guests</h2>
          <GuestTable rows={rows} eventId={ev.event_id} />
          <p className="small mute">Email addresses are not shown here. Open a guest to see everything that happened to them.</p>
        </section>

        <section className="card flat"><h2>After the event</h2>
          <form action={actualAction} className="tools"><input type="hidden" name="token" value={token} /><label htmlFor="actual" style={{ margin: 0 }}>People who actually came (optional)</label><input id="actual" name="actual" defaultValue={ev.actual_attendance ?? ""} inputMode="numeric" style={{ maxWidth: 110 }} /><button className="sec">Save</button></form>
          {ev.actual_attendance != null && <p>Reported total {d.tally.total} vs actual {ev.actual_attendance}: difference {d.tally.total - ev.actual_attendance}.</p>}
          {running && <form action={stopAction}><input type="hidden" name="token" value={token} /><button className="bad">Stop this event (cancels timers, no email sent about it)</button></form>}
        </section>
      </>)}

      {tab === "alerts" && (
        <section aria-labelledby="h-al"><h2 id="h-al" style={{ marginTop: 18 }}>Host alerts</h2>
          {alertCount === 0 && d.review.length === 0 && d.escalations.length === 0 && <p className="card mute">No alerts. Anything the system should not decide for you appears here, never decided silently.</p>}
          {d.escalations.map((e: any) => { const mail = d.mailbox.find((x: any) => x.kind === "escalation" && x.subject.includes(`[${e.guest_id}]`)); return (
            <article className="card" key={e.id}><div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}><span className="chip danger"><i aria-hidden="true">!</i>ESCALATION</span><b>{e.guest_id}</b><span className="small mute">{fmt(e.opened_at)}</span>{e.resolved_at ? <span className="chip success"><i>✓</i>Seen</span> : <span className="chip warning">Open</span>}</div>
              <p>This VIP did not give a clear answer by the time the window closed. They are <b>not counted</b> in the headcount and their reserved seats were released to the waitlist. <b>What to do:</b> contact them yourself if you want to keep a seat.</p>
              {mail && <details><summary>The email that went with it ({mail.status})</summary><b>{mail.subject}</b><pre>{mail.body}</pre></details>}
              {e.resolved_at ? <p className="small mute">Noted: {e.note || "marked seen"}</p> : <form action={resolveEscalationAction} className="tools"><input type="hidden" name="token" value={token} /><input type="hidden" name="guest" value={e.guest_pk} /><label className="sr-only" htmlFor={`en-${e.id}`}>What you decided</label><input id={`en-${e.id}`} name="note" placeholder="What you decided (optional)" /><button className="sec">Mark seen</button></form>}
            </article>); })}
          {extras.map((g: any) => <article className="card" key={g.id}><div style={{ display: "flex", gap: 8 }}><span className="chip warning"><i aria-hidden="true">⚑</i>Host call</span><b>{g.guest_id}</b></div><p>This VIP named {g.vip_extra_plus_ones} more plus-one{g.vip_extra_plus_ones > 1 ? "s" : ""} than the one seat held for them. The system seated the VIP and one plus-one. <b>What to do:</b> decide about the extra guest{g.vip_extra_plus_ones > 1 ? "s" : ""} yourself.</p></article>)}
          {d.review.map((r: any) => <article className="card" key={r.id}><div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}><span className="chip warning"><i aria-hidden="true">?</i>Needs review</span>{r.guest_id && <b>{r.guest_id}</b>}<span className="small mute">{fmt(r.created_at)}</span>{r.status === "resolved" && <span className="chip success"><i>✓</i>Seen</span>}</div>
            <p><b>{r.reason}.</b> {r.detail}</p>{r.reply_id && r.guest_id && <p><a href={`/e/${token}/g/${r.guest_id}`}>See the reply and what was understood</a></p>}
            {r.status === "open" ? <form action={resolveReviewAction} className="tools"><input type="hidden" name="token" value={token} /><input type="hidden" name="id" value={r.id} /><label className="sr-only" htmlFor={`rv-${r.id}`}>Your decision</label><input id={`rv-${r.id}`} name="resolution" placeholder="Your decision (optional)" /><button className="sec">Mark seen</button></form> : <p className="small mute">Noted: {r.resolution}</p>}</article>)}
          {d.late.length > 0 && <article className="card"><h3>Replies not counted (late, or from guests who already declined)</h3><ul>{d.late.map((r: any) => <li key={r.id}><b>{r.guest_id}</b> <span className="chip neutral">{r.kind}</span> <span className="small mute">{fmt(r.received_at)}</span><br /><span className="small">{String(r.body).slice(0, 220)}</span></li>)}</ul></article>}
          <article className="card"><h3>Emails to the host (read-only copies)</h3>{hostMails.length === 0 ? <p className="mute">None yet. The Final headcount and any ESCALATION are sent when the window closes.</p> : hostMails.map((x: any) => <details key={x.id}><summary><b>{x.subject}</b> <span className="chip neutral">{mailChip(x)}</span> <span className="chip info">{x.status}</span> <span className="small mute">{fmt(x.created_at)}</span></summary><pre>{linkify(x.body)}</pre></details>)}</article>
        </section>
      )}

      {tab === "closeout" && (
        <section aria-labelledby="h-co"><h2 id="h-co" style={{ marginTop: 18 }}>Close out</h2>
          {running && <div className="banner info"><b>Not yet.</b><span>The window is still open. This is a preview of the final list if it closed now. Approval opens when the window closes ({fmt(ev.closes_at)}).</span></div>}
          <div className="card"><h3>Final list{running ? " (preview)" : ""}</h3><pre data-testid="final-list">{finalText}</pre>
            <div className="tools"><CopyButton text={finalText} label="Copy final list" />{finalMail && <span className={d.tally.lines.join("\n") === finalMail.body.split("\n").filter((l: string) => /^G\d+ \|/.test(l)).join("\n") ? "chip success" : "chip danger"}>{d.tally.lines.join("\n") === finalMail.body.split("\n").filter((l: string) => /^G\d+ \|/.test(l)).join("\n") ? "✓ Matches the email the host received" : "✕ Differs from the email"}</span>}</div>
            <p style={{ margin: "8px 0 0" }}>Total headcount (including plus-ones)</p><p className="num" style={{ fontSize: 44, margin: 0, fontWeight: 600 }} data-testid="total-headcount">{d.tally.total}</p>
            <p className="small">Veg {d.tally.diets.veg} · Non-veg {d.tally.diets.non_veg} · Jain {d.tally.diets.jain} · Not stated {d.tally.diets.not_stated}{d.tally.allergies.map((a) => ` · Allergy (${a.text}) ${a.count}`)}</p>
            {d.tally.vipExtraFlags.map((f) => <div key={f.guestId} className="banner warn"><b>Host call.</b><span>{f.guestId} named {f.extra} more plus-one(s). Only the VIP and one plus-one are counted.</span></div>)}
          </div>
          {openEsc.length > 0 && <div className="banner bad" role="alert"><b>Silent VIPs.</b><span>{openEsc.map((e: any) => e.guest_id).join(", ")} did not reply and are not in this number. You must tick that you have seen them before you can approve.</span></div>}
          <div className="card"><h3>What the caterer will receive</h3>
            <p className="small mute" style={{ margin: 0 }}>To: {ev.caterer_email ?? "the address you type when you approve"}</p>
            <p style={{ margin: "4px 0" }}><b>{T.caterer({ eventId: ev.event_id, eventName: ev.event_name, total: d.tally.total }).subject}</b></p>
            <pre>{T.caterer({ eventId: ev.event_id, eventName: ev.event_name, total: d.tally.total }).body}</pre><p className="small mute">Only the total number. No names, no dietary detail. Sent once.</p>
            {ev.status === "approved" ? <div className="banner ok"><b>Approved.</b><span>{d.approval?.caterer_sent_at ? `Sent ${fmt(d.approval.caterer_sent_at)}.` : "Queued."} The button is locked.</span></div> : ev.status === "closed" ? (
              <div className="tools">
                {approvalLink && dry ? <a className="btn" href={approvalLink}>Approve and send to caterer</a> : <button disabled aria-disabled="true">Approve and send to caterer</button>}
                <form action={holdAction} className="tools" style={{ margin: 0 }}><input type="hidden" name="token" value={token} /><input type="hidden" name="held" value={d.approval?.held ? "0" : "1"} /><label className="sr-only" htmlFor="hold-note">Hold note</label><input id="hold-note" name="note" placeholder="Hold note (optional)" /><button className="sec">{d.approval?.held ? "Release hold" : "Hold"}</button></form>
              </div>) : null}
            {ev.status === "closed" && !(approvalLink && dry) && <p className="small mute">Approve with the single-use link in the <b>[{ev.event_id}] Final headcount</b> email sent to {ev.host_email}.</p>}
            {d.approval?.held && <div className="banner warn"><b>On hold.</b><span>Nothing has gone to the caterer.{d.approval.hold_note ? ` Note: ${d.approval.hold_note}` : ""}</span></div>}
          </div>
        </section>
      )}

      {tab === "mailbox" && (() => {
        const list = d.mailbox; const sel = list.find((x: any) => x.id === selMail) ?? list[list.length - 1];
        return (
          <section aria-labelledby="h-mb"><h2 id="h-mb" style={{ marginTop: 18 }}>Mailbox</h2>
            {dry && <div className="banner info"><b>Test mode. Not part of the case.</b><span>Every email the system wrote for this event. In a dry run, none are sent.</span></div>}
            <div className="grid2" style={{ gridTemplateColumns: "minmax(260px, 2fr) 3fr" }}>
              <div className="card" tabIndex={0} role="region" aria-label="Email list, scrollable" style={{ margin: 0, padding: 0, maxHeight: 520, overflow: "auto" }}>
                {list.length === 0 ? <p className="mute" style={{ padding: 16 }}>No emails yet.</p> : list.slice().reverse().map((x: any) => <a key={x.id} href={`/e/${token}?tab=mailbox&m=${x.id}`} aria-current={sel?.id === x.id ? "true" : undefined} style={{ display: "block", padding: "9px 14px", borderBottom: "1px solid var(--line)", textDecoration: "none", color: "inherit", background: sel?.id === x.id ? "var(--brass-100)" : undefined }}><span className="chip neutral">{mailChip(x)}</span> <span className="small mute">{fmtTime(x.created_at)}</span><div className="small" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{x.subject}</div><div className="small mute">{x.guest_id ? x.guest_id : x.kind === "caterer" ? "caterer" : "host"} · {x.status}</div></a>)}
              </div>
              <div className="card" style={{ margin: 0 }}>{sel ? <>
                <p className="small mute" style={{ margin: 0 }}>From the agency Gmail · To {sel.to_address} · {fmt(sel.created_at)} · <span className="chip info">{sel.status}</span> <span className="chip neutral">{mailChip(sel)}</span></p>
                <h3 style={{ marginTop: 8 }}>{sel.subject}</h3><pre>{linkify(sel.body)}</pre></> : <p className="mute">Select an email.</p>}</div>
            </div>
            {dry && running && <div className="card"><h2>Simulate guest reply</h2><p className="small mute">Test mode. Not part of the case. The system processes it like a real reply.</p><SimulateForm token={token} action={simulateAction} guests={d.rows.map((g: any) => ({ pk: g.id, label: `${g.guest_id} · ${g.name}${g.vip ? " (VIP)" : ""}` }))} /></div>}
          </section>);
      })()}

      {tab === "log" && (
        <section className="card" style={{ marginTop: 18 }}><h2>Log (latest 80)</h2><div className="tablewrap" tabIndex={0} role="region" aria-label="Table, scrollable"><table><tbody>{d.audit.map((a: any) => <tr key={a.id}><td className="small num">{fmt(a.at)}</td><td><span className={`chip ${a.level === "error" ? "danger" : a.level === "warn" ? "warning" : "neutral"}`}>{a.level}</span></td><td>{a.type}</td><td>{a.message}</td></tr>)}</tbody></table></div></section>
      )}
    </>
  );
}

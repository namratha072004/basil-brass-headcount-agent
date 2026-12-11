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
import { GUEST_STATES } from "@/design/tokens";
import ConfirmButton from "@/components/ConfirmButton";
import ModeBadge from "@/components/ModeBadge";
import Tile from "@/components/Tile";
import SeatBar from "@/components/SeatBar";
import Funnel from "@/components/Funnel";
import StageStrip from "@/components/StageStrip";
import GuestTable, { type GuestRow } from "@/components/GuestTable";
import CopyButton from "@/components/CopyButton";
import SimulateForm from "@/components/SimulateForm";
import MaskedText, { MaskedEmail } from "@/components/MaskedText";
import AutoRefresh from "@/components/AutoRefresh";
import { addGuestAction, removeGuestAction, setVipAction, actualAction, assignReplyAction, closeNowAction, holdAction, resolveEscalationAction, resolveReviewAction, settingsAction, simulateAction, startApprovalAction, handleExtraAction, stopAction, tickAction, vipExtraAction } from "./actions";

export const dynamic = "force-dynamic";
const linkify = (t: string) => t.split(/(https?:\/\/\S+)/).map((p, i) => (/^https?:\/\//.test(p) ? <a key={i} href={p}>{p}</a> : p));
const DIET: Record<string, string> = { veg: "Veg", non_veg: "Non-veg", jain: "Jain", not_stated: "Not stated" };
const KIND: Record<string, string> = { invite: "Invite", reminder: "Reminder", clarify: "Clarify", waitlist: "Waitlist", waitlist_partial: "Waitlist", seat_confirmed: "Seat confirmed", moved_up: "Moved up", final_headcount: "Final headcount", escalation: "ESCALATION", caterer: "Caterer", validation_error: "Validation error", host_notice: "Host notice", host_decision: "Host decision" };
const FILTERS: { key: string; label: string; test: (x: any) => boolean }[] = [
  { key: "all", label: "All", test: () => true },
  { key: "invite", label: "Invite", test: (x) => x.kind === "invite" },
  { key: "reminder", label: "Reminder", test: (x) => x.kind === "reminder" },
  { key: "clarify", label: "Clarify", test: (x) => x.kind === "clarify" },
  { key: "waitlist", label: "Waitlist", test: (x) => x.kind === "waitlist" || x.kind === "waitlist_partial" },
  { key: "seat", label: "Seat confirmed", test: (x) => x.kind === "seat_confirmed" },
  { key: "moved", label: "Moved up", test: (x) => x.kind === "moved_up" },
  { key: "final", label: "Final headcount", test: (x) => x.kind === "final_headcount" },
  { key: "escalation", label: "ESCALATION", test: (x) => x.kind === "escalation" || x.kind === "host_decision" },
  { key: "caterer", label: "Caterer", test: (x) => x.kind === "caterer" },
  { key: "error", label: "Errors and blocked", test: (x) => ["failed", "blocked", "suppressed"].includes(x.status) || x.kind === "validation_error" },
];
const mailChip = (m: any) => (m.kind === "reminder" ? `Reminder ${m.sequence}` : KIND[m.kind] ?? m.kind);

export default async function Dash({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ tab?: string; m?: string; saved?: string; err?: string; kind?: string }> }) {
  const { token } = await params; const { tab: rawTab = "guests", m: selMail, saved, err, kind: kindFilter = "all" } = await searchParams;
  const tab = ({ board: "guests", closeout: "guests", mailbox: "emails", log: "settings" } as Record<string, string>)[rawTab] ?? (["guests", "alerts", "edit", "emails", "settings"].includes(rawTab) ? rawTab : "guests");
  const tz = await hostTz();
  const fmt = (d: Date | string) => fmtDT(d, tz); const fmtTime = (d: Date | string) => fmtT(d, tz);
  const sql = await getDb();
  const ev = await eventByToken(sql, token);
  if (!ev) notFound();
  const real = new Date();
  const d = await loadDashboard(sql, ev, real);
  const hr = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: tz }).format(real)); const greet = hr < 12 ? "Good morning" : hr < 17 ? "Good afternoon" : "Good evening";
  const dry = ev.email_mode === "dry_run"; const running = ev.status === "running";
  const startedAt = new Date(ev.started_at);
  const marks = timelineMarks(startedAt, ev.reminder_gap_minutes, ev.rsvp_window_minutes);
  const M = boardMetrics(d.rows, ev.venue_capacity);
  const openEsc = d.escalations.filter((e: any) => !e.resolved_at);
  const openReview = d.review.filter((r: any) => r.status === "open");
  const extraCards = d.rows.filter((g: any) => g.vip && (g.vip_extra_plus_ones > 0 || g.host_extra_decided));
  const extras = extraCards.filter((g: any) => !g.host_extra_decided); // still waiting for the host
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
      plusOnes: g.removed_by_host ? "Removed by host" : g.reply_status === "coming" ? (g.plus_ones_stated ? `${g.plus_ones} plus-one${g.plus_ones === 1 ? "" : "s"}${g.waitlisted_plus_ones ? `, ${g.waitlisted_plus_ones} waitlisted` : ""}` : "plus-ones not stated") : "",
      diets, lastEvent: last ? `${last.text} ${fmtTime(last.at)}` : "–", sortTime: last ? last.at.getTime() : 0,
      reminders: `${g.reminders_sent}/${MAX_REMINDERS}${g.clarify_sent ? ` · clarify ${g.clarify_sent}/${MAX_CLARIFY}` : ""}`, next, flags, needsMe: flags.length > 0 || (g.vip && !running && g.reply_status !== "coming" && g.reply_status !== "declined" && g.reply_status !== "opted_out"),
      href: `/e/${token}/g/${g.guest_id}`,
    };
  });

  const feed = [
    ...d.mailbox.map((x: any) => ({ at: new Date(x.created_at), text: <>Email <b>{mailChip(x)}</b> {x.guest_id ? `to ${x.guest_id}` : "to host/caterer"} <span className="mute">({x.status})</span></> })),
    ...d.inbound.map((x: any) => ({ at: new Date(x.received_at), text: <>Reply received{x.guest_id ? ` from ${x.guest_id}` : ""} <span className="mute">({x.outcome ?? x.kind})</span></> })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 14);

  const ICONS: Record<string, string> = {
    guests: "M16 11a3 3 0 1 0-3-3 3 3 0 0 0 3 3Zm-8 0a3 3 0 1 0-3-3 3 3 0 0 0 3 3Zm0 2c-2.7 0-8 1.3-8 4v2h10v-2c0-1.2.6-2.2 1.5-3A10 10 0 0 0 8 13Zm8 0c-2.7 0-8 1.3-8 4v2h16v-2c0-2.7-5.3-4-8-4Z",
    alerts: "M12 22a2.5 2.5 0 0 0 2.5-2.5h-5A2.5 2.5 0 0 0 12 22Zm7-6V11a7 7 0 0 0-5.5-6.8V3a1.5 1.5 0 0 0-3 0v1.2A7 7 0 0 0 5 11v5l-2 2v1h18v-1Z",
    emails: "M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm9 7L4 7.5V8l8 5 8-5v-.5Z",
    settings: "M19.4 13a7.6 7.6 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-1.7-1L15 3.4h-4l-.4 2.6a7 7 0 0 0-1.7 1l-2.4-1-2 3.4 2 1.6a7.6 7.6 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 1.7 1l.4 2.6h4l.4-2.6a7 7 0 0 0 1.7-1l2.4 1 2-3.4ZM13 15.5a3.5 3.5 0 1 1 3.5-3.5 3.5 3.5 0 0 1-3.5 3.5Z",
    report: "M6 2h9l5 5v15H6Zm8 1.5V8h4.5ZM9 12h8v1.6H9Zm0 3.4h8V17H9Z",
    edit: "M3 17.3V21h3.7L17.8 9.9l-3.7-3.7ZM20.7 7a1 1 0 0 0 0-1.4l-2.3-2.3a1 1 0 0 0-1.4 0l-1.8 1.8 3.7 3.7Z",
    plus: "M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6Z",
  };
  const Svg = ({ k }: { k: string }) => <svg className="ico" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d={ICONS[k]} fill="currentColor" /></svg>;
  const Side = (t: string, ico: string, label: string, count = 0) => <li><a href={withTab(t)} aria-current={tab === t ? "page" : undefined}><Svg k={ico} /><span>{label}</span>{count > 0 && <span className="count" aria-label={`${count} open`}>{count}</span>}</a></li>;
  const finalText = d.tally.lines.join("\n");
  const attending = d.rows.filter((g: any) => g.seat_status === "ATTENDING");
  const vipConfirmed = attending.filter((g: any) => g.vip); const guestConfirmed = attending.filter((g: any) => !g.vip);
  const vipPending = d.rows.filter((g: any) => g.vip && g.seat_status !== "ATTENDING" && !["declined", "opted_out"].includes(g.reply_status));
  const waitlisted = d.rows.filter((g: any) => g.seat_status === "WAITLISTED");
  const seatLine = (g: any) => { const ppl = (g.people ?? []).slice(0, g.seats_given); const diets = ppl.map((x: any) => DIET[x.diet] + (x.allergy ? ` (allergy: ${x.allergy})` : "")).join(", "); return (
    <li key={g.id}><span className="num mute">{g.guest_id}</span><span className="who"><a href={`/e/${token}/g/${g.guest_id}`}>{g.name}</a>{g.seats_given > 1 ? <span className="small mute"> + {g.seats_given - 1} plus-one{g.seats_given > 2 ? "s" : ""}</span> : null}{diets ? <div className="small mute">{diets}</div> : null}</span><span className="seats">{g.seats_given} seat{g.seats_given === 1 ? "" : "s"}</span></li>); };

  return (
    <>
      {tab !== "settings" && tab !== "edit" && <AutoRefresh token={token} active={running} />}
      <header className="evhero">
        <p className="eyebrow">{greet}, host</p>
        <div className="evtitle"><h1>{ev.event_name}</h1>
          <span className="chip neutral" title="Event ID">[{ev.event_id}]</span><ModeBadge mode={ev.email_mode} /><span className={`chip ${statusTone}`}>{statusText}</span></div>
        <p className="evmeta">Host {ev.host_email} · capacity {ev.venue_capacity} · reminder gap {ev.reminder_gap_minutes} min · RSVP window {ev.rsvp_window_minutes} min · times in your time zone ({tz}) · <span className="num">{fmt(real)}</span></p>
      </header>
      {dry && <div className="banner info"><b>Dry run.</b><span>Emails are written to the Emails tab. None are sent.</span></div>}
      {!dry && <div className="banner bad"><b>Live.</b><span>Real emails are being sent from the agency Gmail. Guest replies are read from that inbox.</span></div>}
      {readerProvider() === "mock" && <div className="banner warn"><b>Mock reader.</b><span>Replies are read by keyword rules, not the AI. Testing only.</span></div>}
      {(Array.isArray(ev.warnings) ? ev.warnings : []).filter((w: string) => /already uploaded/.test(w)).map((w: string, i: number) => <div key={i} className="banner warn" data-testid="duplicate-warning"><b>Same event ID.</b><span>{w} <a href="/events">All events</a></span></div>)}
      {ev.rsvp_window_minutes > 120 && <div className="banner warn"><b>Long window.</b><span>The window is {ev.rsvp_window_minutes} minutes. The owner expects a result within two hours.</span></div>}
      {openEsc.length > 0 && <div className="banner bad" role="alert"><b>{openEsc.length} VIP{openEsc.length > 1 ? "s have" : " has"} not replied.</b><span>{openEsc.map((e: any) => e.guest_id).join(", ")} {openEsc.length > 1 ? "are" : "is"} not counted and the seats were released. <a href={withTab("alerts")}>See host alerts</a></span></div>}

      <div className="shell">
        <nav className="side" aria-label="Event sections">
          <div className="brandpane"><span className="logo" aria-hidden="true">B</span><div><b>Basil &amp; Brass</b><span>Headcount agent</span></div></div>
          <p className="grp">Primary</p>
          <ul className="flow">
            {Side("guests", "guests", "Guests & headcount")}
            {Side("alerts", "alerts", "Host alerts", alertCount)}
            {Side("edit", "edit", "Edit guest list")}
            {Side("emails", "emails", "Emails")}
          </ul>
          <p className="grp">Secondary</p>
          <ul className="flow">
            {Side("settings", "settings", "Settings")}
            <li><a href={`/e/${token}/report`} data-testid="report-link"><Svg k="report" /><span>Report page</span></a></li>
            <li><a href="/"><Svg k="plus" /><span>New event</span></a></li>
          </ul>
          <p className="sidestate"><span className={`dot ${running ? "live" : ""}`} aria-hidden="true" />{running ? "Window open" : statusText}</p>
        </nav>

        <div className="content">
      {tab === "guests" && (<>
        {saved && <div className="banner ok" role="status"><b>Done.</b><span>{saved}</span></div>}
        {err && <div className="banner bad" role="alert"><b>Not done.</b><span>{err}</span></div>}
        <section className="card" aria-labelledby="h-head" style={{ marginTop: 0 }}>
          <h2 id="h-head">Headcount</h2>
          <div style={{ display: "flex", gap: 28, flexWrap: "wrap", alignItems: "flex-end" }}>
            <div><p className="bignum num" data-testid="headline-total">{d.tally.total}</p><p className="mute small" style={{ margin: "4px 0 0" }}>{running ? "Headcount so far (if the window closed now)" : "Final headcount"} · capacity {M.capacity}</p></div>
            <div style={{ flex: "1 1 260px" }}><SeatBar vip={M.seg.vip} other={M.seg.other} open={M.seg.open} capacity={M.capacity} /></div>
          </div>
          <div className="row" style={{ marginTop: 14 }}>
            <Tile value={M.capacity} label="Capacity" /><Tile value={M.reserved} label="Reserved for VIPs (2 each)" /><Tile value={M.confirmed} label="Confirmed (with plus-ones)" />
            <Tile value={M.waitlisted} label="Waitlisted guests" /><Tile value={M.open} label="Open seats" />
          </div>
        </section>

        <section className="card" aria-labelledby="h-tl"><h2 id="h-tl">Timeline</h2>
          <StageStrip marks={marks} fmt={(x) => fmtTime(x)} now={d.eff} startedAt={startedAt} windowMin={ev.rsvp_window_minutes} closesAt={new Date(ev.closes_at)} status={ev.status} />
          {dry && running && (
            <form action={tickAction} className="tools" style={{ marginTop: 10 }}>
              <input type="hidden" name="token" value={token} />
              <button name="advance" value="">Tick now</button>
              <button name="advance" value="1" className="sec">+1 min and tick</button>
              <button name="advance" value={String(ev.reminder_gap_minutes)} className="sec">+{ev.reminder_gap_minutes} min (one gap) and tick</button>
              <button name="advance" value="next" className="sec">Jump to next timer</button>
              <span className="small mute">Test mode. Not part of the case.{dry && ev.clock_offset_seconds ? ` Virtual clock +${Math.round(ev.clock_offset_seconds / 60)} min.` : ""}</span>
            </form>)}
          {running && <p className="small mute" style={{ marginBottom: 0 }}>Need to close early, change the rules or cancel? Open <a href={withTab("settings")}>Settings</a>.</p>}
        </section>

        <div className="grid2">
          <section className="card" aria-labelledby="h-vip" style={{ margin: 0 }}><h2 id="h-vip">Confirmed VIPs ({vipConfirmed.length})</h2>
            {vipConfirmed.length === 0 ? <p className="mute">No VIP has confirmed yet.</p> : <ul className="plist">{vipConfirmed.map(seatLine)}</ul>}
            {vipPending.length > 0 && <p className="small mute" style={{ marginBottom: 0 }}>Still to answer: {vipPending.map((g: any) => g.guest_id).join(", ")}. Their two seats are held until the window closes.</p>}
          </section>
          <section className="card" aria-labelledby="h-conf" style={{ margin: 0 }}><h2 id="h-conf">Confirmed guests ({guestConfirmed.length})</h2>
            {guestConfirmed.length === 0 ? <p className="mute">No other guest has confirmed yet.</p> : <ul className="plist">{guestConfirmed.map(seatLine)}</ul>}
            {waitlisted.length > 0 && <p className="small mute" style={{ marginBottom: 0 }}>Waitlisted: {waitlisted.map((g: any) => g.guest_id).join(", ")}.</p>}
          </section>
        </div>

        <section className="card" aria-labelledby="h-fun"><h2 id="h-fun">Replies</h2><Funnel f={M.funnel} /></section>

        <section className="card" aria-labelledby="h-guests"><h2 id="h-guests">All guests</h2>
          <GuestTable rows={rows} eventId={ev.event_id} />
          <p className="small mute">Email addresses are not shown here. Open a guest to see everything that happened to them.</p>
        </section>

        <section className="card" aria-labelledby="h-act"><h2 id="h-act">Latest activity</h2>
          {feed.length === 0 ? <p className="mute">No activity yet.</p> : <ul className="feed" tabIndex={0} aria-label="Latest activity, scrollable">{feed.map((f, i) => <li key={i}><span className="small mute num">{fmtTime(f.at)}</span> {f.text}</li>)}</ul>}
        </section>

        <section aria-labelledby="h-co"><h2 id="h-co">Close out and approve</h2>
          {running && <div className="banner info"><b>Not yet.</b><span>The window is still open. This is a preview of the final list if it closed now. Approval opens when the window closes ({fmt(ev.closes_at)}).</span></div>}
          <div className="card"><h3>Final list{running ? " (preview)" : ""}</h3><pre data-testid="final-list">{finalText}</pre>
            <div className="tools"><CopyButton text={finalText} label="Copy final list" /><a className="btn sec" style={{ background: "#E5E1D3", color: "var(--ink)" }} href={`/e/${token}/attendance.xlsx`} data-testid="xlsx-link">Download Excel</a>{finalMail && <span className={d.tally.lines.join("\n") === finalMail.body.split("\n").filter((l: string) => /^G\d+ \|/.test(l)).join("\n") ? "chip success" : "chip danger"}>{d.tally.lines.join("\n") === finalMail.body.split("\n").filter((l: string) => /^G\d+ \|/.test(l)).join("\n") ? "✓ Matches the email the host received" : "✕ Differs from the email"}</span>}</div>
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
                {approvalLink && dry ? <a className="btn" href={approvalLink}>Approve and send to caterer</a> : <form action={startApprovalAction} style={{ margin: 0 }}><input type="hidden" name="token" value={token} /><button data-testid="approve-start">Approve and send to caterer</button></form>}
                <form action={holdAction} className="tools" style={{ margin: 0 }}><input type="hidden" name="token" value={token} /><input type="hidden" name="held" value={d.approval?.held ? "0" : "1"} /><label className="sr-only" htmlFor="hold-note">Hold note</label><input id="hold-note" name="note" placeholder="Hold note (optional)" /><button className="sec">{d.approval?.held ? "Release hold" : "Hold"}</button></form>
              </div>) : null}
            {ev.status === "closed" && !(approvalLink && dry) && <p className="small mute">Press Approve to review and confirm on the next page. (The link in the <b>[{ev.event_id}] Final headcount</b> email sent to {ev.host_email} also works, until you press this button.)</p>}
            {d.approval?.held && <div className="banner warn"><b>On hold.</b><span>Nothing has gone to the caterer.{d.approval.hold_note ? ` Note: ${d.approval.hold_note}` : ""}</span></div>}
          </div>
        </section>
      </>)}

      {tab === "alerts" && (() => {
        type A = { key: string; open: boolean; at: Date; node: React.ReactNode };
        const head = (kind: string, tone: string, icon: string, who: string | null, at: any, open: boolean, doneLabel = "Handled") => (
          <div className="ahead"><span className={`chip ${tone}`}><i aria-hidden="true">{icon}</i>{kind}</span>{who && <b>{who}</b>}<span className="small mute">{fmt(at)}</span>
            <span className={`chip ${open ? "warning" : "success"} astate`}>{open ? <><i aria-hidden="true">●</i>Open: needs you</> : <><i aria-hidden="true">✓</i>{doneLabel}</>}</span></div>);
        const todo = (text: string) => <p className="atodo"><b>What you can do:</b> {text}</p>;
        const alerts: A[] = [];
        for (const e of d.escalations) { const mail = d.mailbox.find((x: any) => x.kind === "escalation" && x.subject.includes(`[${e.guest_id}]`)); const open = !e.resolved_at;
          alerts.push({ key: `esc-${e.id}`, open, at: new Date(e.opened_at), node: (
            <article className="card alert" data-testid="alert-card">{head("VIP did not reply", "danger", "!", e.guest_id, e.opened_at, open)}
              <p><b>What happened:</b> this VIP gave no clear answer before the window closed. They are <b>not counted</b> and their reserved seats went to the waitlist.</p>
              {open ? <>{todo("contact them yourself if you still want to keep a seat, then mark this as handled.")}
                <form action={resolveEscalationAction} className="tools"><input type="hidden" name="token" value={token} /><input type="hidden" name="guest" value={e.guest_pk} /><label className="sr-only" htmlFor={`en-${e.id}`}>What you did</label><input id={`en-${e.id}`} name="note" placeholder="What you did, e.g. called them (optional)" /><button data-testid="handle-alert">Mark as handled</button></form></>
                : <p className="small mute">Handled{e.note ? `: ${e.note}` : "."}</p>}
              {mail && <details><summary>The email that went with it ({mail.status})</summary><b>{mail.subject}</b><MaskedText text={mail.body} /></details>}
            </article>) }); }
        for (const g of extraCards) { const asked = Math.max(0, g.plus_ones - 1); const open = !g.host_extra_decided; const mail = d.mailbox.find((x: any) => x.kind === "host_decision" && x.subject.includes(`[${g.guest_id}]`));
          alerts.push({ key: `extra-${g.id}`, open, at: (d.lastIn.get(g.id) as Date | undefined) ?? new Date(ev.started_at), node: (
            <article className="card alert" data-testid="alert-card">{head("VIP wants to bring more guests", "warning", "⚑", `${g.guest_id} · ${g.name}`, (d.lastIn.get(g.id) as Date | undefined) ?? ev.started_at, open, "Decided")}
              <p><b>What happened:</b> this VIP asked to bring <b>{asked} more guest{asked === 1 ? "" : "s"}</b> than the one plus-one allowed. They are seated with one plus-one for now. The extra guest{asked === 1 ? " is" : "s are"} <b>{g.host_extra_allowed > 0 ? "counted" : "not counted"}</b>.</p>
              {open && running && <>{todo(`allow ${asked} extra (needs open seats), or keep the VIP at one plus-one. The VIP is told by email either way.`)}
                <form action={vipExtraAction} className="tools"><input type="hidden" name="token" value={token} /><input type="hidden" name="guest" value={g.id} />
                  <button name="choice" value="allow" data-testid={`allow-${g.guest_id}`}>Allow {asked} extra</button><button name="choice" value="keep" className="sec">Keep VIP + 1</button></form>
                <form action={handleExtraAction} className="tools"><input type="hidden" name="token" value={token} /><input type="hidden" name="guest" value={g.id} /><button className="sec" data-testid="handle-alert">I already dealt with it</button></form></>}
              {open && !running && <><p className="small mute">The window is closed, so the seats can no longer be changed here. If you have dealt with it yourself, mark it handled.</p>
                <form action={handleExtraAction} className="tools"><input type="hidden" name="token" value={token} /><input type="hidden" name="guest" value={g.id} /><button data-testid="handle-alert">Mark as handled</button></form></>}
              {!open && <p className="small mute">Your decision: {g.host_extra_allowed > 0 ? `allowed ${g.host_extra_allowed} extra guest${g.host_extra_allowed > 1 ? "s" : ""}.` : "kept at VIP + one plus-one."}</p>}
              {mail && <details><summary>The email we sent you about it ({mail.status})</summary><b>{mail.subject}</b><MaskedText text={mail.body} /></details>}
            </article>) }); }
        for (const u of d.unmatched) { const open = d.review.some((r: any) => r.reply_id === u.id && r.status === "open"); const text = String(u.body).split("\n").filter((l: string) => !l.trim().startsWith(">")).join("\n").trim().slice(0, 320);
          alerts.push({ key: `un-${u.id}`, open, at: new Date(u.received_at), node: (
            <article className="card alert" data-testid="unmatched-card">{head("Reply we could not match", "warning", "?", null, u.received_at, open)}
              <p><b>What happened:</b> {u.kind === "ambiguous" ? "this sender is on the guest list of more than one event, so we could not tell which one it answers." : "this email came from an address that is not on the guest list of this event."} <b>Nothing was counted.</b> Usually the guest answered from a different address.</p>
              <p className="small mute" style={{ margin: "0 0 6px" }}>From <MaskedEmail address={u.from_address} /> · Subject: {u.subject}</p>
              <blockquote className="quote">{text || "(no text)"}</blockquote>
              {open && running && <>{todo("pick the guest it belongs to and we read it like a normal reply, or ignore it.")}
                <form action={assignReplyAction} className="tools"><input type="hidden" name="token" value={token} /><input type="hidden" name="reply" value={u.id} />
                  <label className="sr-only" htmlFor={`as-${u.id}`}>Which guest is this reply from</label>
                  <select id={`as-${u.id}`} name="guest" required defaultValue="" style={{ maxWidth: 280 }}><option value="" disabled>Which guest is this from?</option>{d.rows.map((g: any) => <option key={g.id} value={g.id}>{g.guest_id} · {g.name}</option>)}</select>
                  <button data-testid="assign-reply">Count it as this guest's answer</button><button name="do" value="ignore" formNoValidate className="sec">Ignore</button></form></>}
              {open && !running && <p className="small mute">The window is closed, so this reply can no longer be counted.</p>}
            </article>) }); }
        for (const r of d.review.filter((x: any) => !d.unmatched.some((u: any) => u.id === x.reply_id))) { const open = r.status === "open";
          alerts.push({ key: `rv-${r.id}`, open, at: new Date(r.created_at), node: (
            <article className="card alert" data-testid="alert-card">{head("Needs your review", "warning", "?", r.guest_id, r.created_at, open)}
              <p><b>What happened:</b> {r.reason}. {r.detail}</p>
              {r.reply_id && r.guest_id && <p><a href={`/e/${token}/g/${r.guest_id}`}>See the reply and what was understood</a></p>}
              {open ? <>{todo("check it, fix it with the guest if needed, then mark it handled.")}
                <form action={resolveReviewAction} className="tools"><input type="hidden" name="token" value={token} /><input type="hidden" name="id" value={r.id} /><label className="sr-only" htmlFor={`rv-${r.id}`}>What you did</label><input id={`rv-${r.id}`} name="resolution" placeholder="What you did (optional)" /><button data-testid="handle-alert">Mark as handled</button></form></>
                : <p className="small mute">Handled{r.resolution ? `: ${r.resolution}` : "."}</p>}
            </article>) }); }
        const openA = alerts.filter((a) => a.open).sort((a, b) => b.at.getTime() - a.at.getTime()); const doneA = alerts.filter((a) => !a.open).sort((a, b) => b.at.getTime() - a.at.getTime());
        return (
        <section aria-labelledby="h-al"><h2 id="h-al">Host alerts</h2>
          {saved && <div className="banner ok" role="status"><b>Done.</b><span>{saved}</span></div>}
          {err && <div className="banner bad" role="alert"><b>Not done.</b><span>{err}</span></div>}
          <div className="asummary" data-testid="alert-summary"><b>{openA.length} open</b> · {doneA.length} handled{alerts.length > 0 && <span className="meter small-meter" aria-hidden="true"><span style={{ display: "block", height: "100%", background: "var(--basil-700)", width: `${Math.round((doneA.length / alerts.length) * 100)}%` }} /></span>}</div>
          {alerts.length === 0 && <p className="card mute">No alerts. Anything the system should not decide for you appears here, never decided silently.</p>}
          {openA.length === 0 && alerts.length > 0 && <p className="card mute"><b>All clear.</b> Everything has been handled.</p>}
          {openA.map((a) => <div key={a.key}>{a.node}</div>)}
          {doneA.length > 0 && <details className="handled"><summary><b>Handled ({doneA.length})</b></summary>{doneA.map((a) => <div key={a.key}>{a.node}</div>)}</details>}
          {d.late.length > 0 && <article className="card"><h3>Replies not counted (late, or from guests who already declined)</h3><ul>{d.late.map((r: any) => <li key={r.id}><b>{r.guest_id}</b> <span className="chip neutral">{r.kind}</span> <span className="small mute">{fmt(r.received_at)}</span><br /><span className="small">{String(r.body).slice(0, 220)}</span></li>)}</ul></article>}
          <article className="card"><h3>Emails to the host (read-only copies)</h3>{hostMails.length === 0 ? <p className="mute">None yet. The Final headcount and any ESCALATION are sent when the window closes.</p> : hostMails.map((x: any) => <details key={x.id}><summary><b>{x.subject}</b> <span className="chip neutral">{mailChip(x)}</span> <span className="chip info">{x.status}</span> <span className="small mute">{fmt(x.created_at)}</span></summary><MaskedText text={x.body} /></details>)}</article>
        </section>); })()}

      {tab === "edit" && (() => {
        const live = d.rows.filter((g: any) => !g.removed_by_host); const gone = d.rows.filter((g: any) => g.removed_by_host);
        const canEdit = running || ev.status === "closed";
        return (
        <section aria-labelledby="h-edit"><h2 id="h-edit">Edit guest list</h2>
          {saved && <div className="banner ok" role="status"><b>Done.</b><span>{saved}</span></div>}
          {err && <div className="banner bad" role="alert"><b>Not done.</b><span>{err}</span></div>}
          <div className="card" data-testid="edit-intro">
            <p style={{ margin: 0 }}>Use this when you have talked to a guest or a VIP and the list has to change: remove a guest, add a guest or a VIP, or make someone a VIP. Seats and the headcount update straight away.</p>
            <p className="small mute" style={{ marginBottom: 0 }}>{ev.status === "approved" ? "The caterer has already been told, so the list is locked." : ev.status === "stopped" ? "This event is stopped, so the list is locked." : <>Nothing is sent to the caterer from here. {running ? "The Final headcount still goes to you when the window closes, and the caterer still gets one email only after you approve." : "The total on the approve page always uses the list as it is when you approve."} Guests you remove are not emailed: tell them yourself.</>}</p>
          </div>
          {canEdit && running && <div className="card"><h3>Add a guest or a VIP</h3>
            <form action={addGuestAction} className="tools" style={{ alignItems: "flex-end" }}>
              <input type="hidden" name="token" value={token} />
              <div className="field" style={{ margin: 0 }}><label htmlFor="ag-name">Name</label><input id="ag-name" name="name" required maxLength={120} autoComplete="off" /></div>
              <div className="field" style={{ margin: 0 }}><label htmlFor="ag-email">Email</label><input id="ag-email" name="email" type="email" required autoComplete="off" /></div>
              <label style={{ fontWeight: 400 }}><input type="checkbox" name="vip" value="yes" data-testid="add-vip" /> VIP (two seats reserved)</label>
              <button data-testid="add-guest">Add and invite</button>
            </form>
            <p className="small mute" style={{ marginBottom: 0 }}>They get the normal invite now, then the usual reminders. A new VIP needs room for two reserved seats.</p>
          </div>}
          <div className="card"><h3>Guests ({live.length})</h3>
            <div className="tablewrap" tabIndex={0} role="region" aria-label="Guest list, scrollable"><table>
              <thead><tr><th scope="col">ID</th><th scope="col">Name</th><th scope="col">Status</th><th scope="col">Seats</th><th scope="col">Change</th></tr></thead>
              <tbody>{live.map((g: any) => { const st = liveState({ vip: g.vip, reply_status: g.reply_status, seat_status: g.seat_status, reminders_sent: g.reminders_sent, windowOpen: running, promoted: d.promoted.has(g.id) }); return (
                <tr key={g.id} data-testid="edit-row" data-guest={g.guest_id}>
                  <td className="num">{g.guest_id}</td>
                  <td>{g.name}{g.vip && <> <span className="chip brass">VIP</span></>}<div className="small mute"><MaskedEmail address={g.email} /></div></td>
                  <td>{GUEST_STATES[st].label}</td><td className="num">{g.seats_given}</td>
                  <td>{canEdit ? <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                    <form action={removeGuestAction}><input type="hidden" name="token" value={token} /><input type="hidden" name="guest" value={g.id} />
                      <ConfirmButton className="bad" testId="remove-guest" message={`Remove ${g.guest_id} (${g.name}) from the list${g.vip ? " and release their reserved seats" : ""}? They will not be emailed.`}>Remove</ConfirmButton></form>
                    {running && <form action={setVipAction}><input type="hidden" name="token" value={token} /><input type="hidden" name="guest" value={g.id} /><input type="hidden" name="vip" value={g.vip ? "no" : "yes"} />
                      <button className="ghost" data-testid="toggle-vip">{g.vip ? "Make regular guest" : "Make VIP"}</button></form>}
                  </div> : <span className="mute">Locked</span>}</td>
                </tr>); })}</tbody></table></div>
          </div>
          {gone.length > 0 && <div className="card flat"><h3>Removed by you ({gone.length})</h3>
            <ul>{gone.map((g: any) => <li key={g.id}><span className="num">{g.guest_id}</span> {g.name}</li>)}</ul></div>}
        </section>);
      })()}

      {tab === "emails" && (() => {
        const flt = FILTERS.find((f) => f.key === kindFilter) ?? FILTERS[0]!; const list = d.mailbox.filter(flt.test); const sel = list.find((x: any) => x.id === selMail) ?? list[list.length - 1];
        return (
          <section aria-labelledby="h-mb"><h2 id="h-mb">Emails</h2>
            <p className="mute small" style={{ marginTop: 0 }}>Every email the system wrote for this event: invites, reminders, clarifying questions, seat notices, and the emails to you and the caterer.{dry ? " In a dry run they are drafts and none are sent." : " Sent ones went out from the agency Gmail."}</p>
            <nav className="tabs" aria-label="Filter emails by type" data-testid="mail-filters">{FILTERS.map((f) => { const n = d.mailbox.filter(f.test).length; return <a key={f.key} href={`/e/${token}?tab=emails&kind=${f.key}`} aria-current={flt.key === f.key ? "page" : undefined}>{f.label}<span className="small mute"> {n}</span></a>; })}</nav>
            <div className="grid2" style={{ gridTemplateColumns: "minmax(260px, 2fr) 3fr", marginTop: 12 }}>
              <div className="card" tabIndex={0} role="region" aria-label="Email list, scrollable" style={{ margin: 0, padding: 0, maxHeight: 560, overflow: "auto" }}>
                {list.length === 0 ? <p className="mute" style={{ padding: 16 }}>{d.mailbox.length === 0 ? "No emails yet." : "No emails of this type."}</p> : list.slice().reverse().map((x: any) => <a key={x.id} data-testid="mail-row" data-mail-id={x.id} data-kind={x.kind} data-status={x.status} data-guest={x.guest_id ?? ""} href={`/e/${token}?tab=emails&kind=${flt.key}&m=${x.id}`} aria-current={sel?.id === x.id ? "true" : undefined} style={{ display: "block", padding: "9px 14px", borderBottom: "1px solid var(--line)", textDecoration: "none", color: "inherit", background: sel?.id === x.id ? "var(--brass-100)" : undefined }}><span className="chip neutral">{mailChip(x)}</span> <span className="small mute">{fmtTime(x.created_at)}</span><div className="small" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{x.subject}</div><div className="small mute">{x.guest_id ? x.guest_id : x.kind === "caterer" ? "caterer" : "host"} · {x.status === "blocked" ? "BLOCKED" : x.status}</div></a>)}
              </div>
              <div className="card" data-testid="mail-detail" data-mail-id={sel?.id ?? ""} data-kind={sel?.kind ?? ""} data-status={sel?.status ?? ""} style={{ margin: 0 }}>{sel ? <>
                <p className="small mute" data-testid="mail-meta" style={{ margin: 0 }}>From the agency Gmail · To <MaskedEmail address={sel.to_address} /> · {fmt(sel.created_at)} · <span className="chip info">{sel.status}</span> <span className="chip neutral">{mailChip(sel)}</span></p>
                <h3 data-testid="mail-subject" style={{ marginTop: 8 }}>{sel.subject}</h3><MaskedText text={sel.body} /></> : <p className="mute">Select an email.</p>}</div>
            </div>
            {dry && running && <div className="card"><h2>Simulate guest reply</h2><p className="small mute">Test mode. Not part of the case. The system processes it like a real reply.</p><SimulateForm token={token} action={simulateAction} guests={d.rows.map((g: any) => ({ pk: g.id, label: `${g.guest_id} · ${g.name}${g.vip ? " (VIP)" : ""}` }))} /></div>}
          </section>);
      })()}

      {tab === "settings" && (
        <section aria-labelledby="h-set"><h2 id="h-set">Settings</h2>
          {saved && <div className="banner ok" role="status"><b>Saved.</b><span>{saved}. Timers and seats were updated.</span></div>}
          {err && <div className="banner bad" role="alert"><b>Not saved.</b><span>{err}</span></div>}
          <div className="card"><h3>Event rules</h3>
            <p className="small mute" style={{ marginTop: 0 }}>These three numbers came from the Event sheet of your Excel file. You can correct them while the RSVP window is open. Reminders, the close time and the seats follow the new values straight away.</p>
            <form action={settingsAction}>
              <input type="hidden" name="token" value={token} />
              <div className="field"><label htmlFor="venue_capacity">Venue capacity (seats)</label><input id="venue_capacity" name="venue_capacity" inputMode="numeric" defaultValue={ev.venue_capacity} disabled={!running} required style={{ maxWidth: 180 }} /><small>Must stay at least two seats per VIP, and cannot take away a seat already confirmed. More room moves waitlisted guests up.</small></div>
              <div className="field"><label htmlFor="reminder_gap_minutes">Reminder gap (minutes)</label><input id="reminder_gap_minutes" name="reminder_gap_minutes" inputMode="numeric" defaultValue={ev.reminder_gap_minutes} disabled={!running} required style={{ maxWidth: 180 }} /><small>Reminder 1 goes this long after the invite, reminder 2 after twice this. Never more than two.</small></div>
              <div className="field"><label htmlFor="rsvp_window_minutes">RSVP window (minutes)</label><input id="rsvp_window_minutes" name="rsvp_window_minutes" inputMode="numeric" defaultValue={ev.rsvp_window_minutes} disabled={!running} required style={{ maxWidth: 180 }} /><small>Counted from when the file was uploaded. Must be at least as long as the reminder gap.</small></div>
              {running ? <button data-testid="save-rules">Save rules</button> : <p className="help">The RSVP window is closed, so the rules are locked.</p>}
            </form>
          </div>
          <div className="card"><h3>Fixed by the case</h3>
            <p className="help" style={{ margin: 0 }}>At most 2 reminders per guest. One clarifying email. Two seats reserved for every VIP. Never an email to a guest who declined or opted out. The caterer gets one email, with the total only, after you approve. The host email comes only from your file.</p>
          </div>
          {(running || ev.status === "closed") && (
            <div className="card" data-testid="cancel-card"><h3>{running ? "Close early or cancel" : "Cancel this event"}</h3>
              <p className="small mute" style={{ marginTop: 0 }}>Not part of the case: added for real life, when an event is cancelled or the host changes plans.</p>
              {running && <details><summary><b>Close the window now</b></summary>
                <p>This closes the RSVP window immediately. Replies already received are counted, reminders stop, guests who have not replied count as not attending, unused VIP seats are released, and the Final headcount goes to you now. The caterer still gets nothing until you approve.</p>
                <form action={closeNowAction} className="tools"><input type="hidden" name="token" value={token} />
                  <label style={{ fontWeight: 400 }}><input type="checkbox" name="confirm" value="yes" required data-testid="close-confirm" /> I understand and want to close the window now.</label>
                  <button className="bad" data-testid="close-now">Close the window now</button></form>
              </details>}
              <details style={{ marginTop: 8 }} open={!running}><summary><b>Cancel this event</b></summary>
                <p>Stops the event: timers are cancelled and any email still waiting is not sent. {running ? "" : "The caterer will not get an email and the approval is blocked. "}Nothing is sent to guests or the caterer about the cancellation, so tell them yourself. Emails already sent cannot be taken back.</p>
                <form action={stopAction}><input type="hidden" name="token" value={token} /><button className="bad">Cancel this event</button></form>
              </details>
            </div>)}
          <section className="card flat"><h3>After the event</h3>
            <form action={actualAction} className="tools"><input type="hidden" name="token" value={token} /><label htmlFor="actual" style={{ margin: 0 }}>People who actually came (optional)</label><input id="actual" name="actual" defaultValue={ev.actual_attendance ?? ""} inputMode="numeric" style={{ maxWidth: 110 }} /><button className="sec">Save</button></form>
            {ev.actual_attendance != null && <p>Reported total {d.tally.total} vs actual {ev.actual_attendance}: difference {d.tally.total - ev.actual_attendance}.</p>}
          </section>
          <div className="card"><h3>Activity log (latest 60)</h3><div className="tablewrap" tabIndex={0} role="region" aria-label="Table, scrollable"><table><tbody>{d.audit.map((a: any) => <tr key={a.id}><td className="small num">{fmt(a.at)}</td><td><span className={`chip ${a.level === "error" ? "danger" : a.level === "warn" ? "warning" : "neutral"}`}>{a.level}</span></td><td>{a.type}</td><td>{a.message}</td></tr>)}</tbody></table></div></div>
        </section>
      )}
        </div>
      </div>
    </>
  );
}

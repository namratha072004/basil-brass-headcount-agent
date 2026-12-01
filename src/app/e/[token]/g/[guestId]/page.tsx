import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { audit } from "@/lib/engine/audit";
import { eventByToken } from "@/lib/engine/host";
import { fmtDT, hostTz } from "@/lib/tz";
import { liveState, seatReason } from "@/lib/logic/guestState";
import StatusChip, { VipChip } from "@/components/StatusChip";

export const dynamic = "force-dynamic";
const DIET: Record<string, string> = { veg: "Veg", non_veg: "Non-veg", jain: "Jain", not_stated: "Not stated" };
const KIND: Record<string, string> = { invite: "Invitation", reminder: "Reminder", clarify: "Clarifying email", waitlist: "Waitlist notice", waitlist_partial: "Waitlist notice (plus-one)", seat_confirmed: "Seat confirmed", moved_up: "Moved up from the waitlist" };

export default async function GuestPage({ params }: { params: Promise<{ token: string; guestId: string }> }) {
  const { token, guestId } = await params;
  const tz = await hostTz(); const fmt = (d: any) => fmtDT(d, tz);
  const sql = await getDb();
  const ev = await eventByToken(sql, token);
  if (!ev) notFound();
  const [g] = await sql.query<any>("select g.*, c.name, c.email from guests g join guest_contacts c on c.guest_pk = g.id where g.event_pk = $1 and g.guest_id = $2", [ev.id, guestId]);
  if (!g) notFound();
  const [mails, reps, reviews] = await Promise.all([
    sql.query<any>("select * from outbox where guest_pk = $1 order by created_at, id", [g.id]),
    sql.query<any>("select * from inbound_replies where guest_pk = $1 order by received_at", [g.id]),
    sql.query<any>("select * from host_review_queue where guest_pk = $1 order by created_at", [g.id]),
  ]);
  await audit(sql, ev.id, "info", "verify_open", `Host opened the guest view for ${guestId}`); // trust metric: how often the host verifies
  const running = ev.status === "running";
  const state = liveState({ vip: g.vip, reply_status: g.reply_status, seat_status: g.seat_status, reminders_sent: g.reminders_sent, windowOpen: running, promoted: mails.some((m) => m.kind === "moved_up") });
  const items = [
    ...mails.map((m) => ({ at: new Date(m.created_at), kind: "mail" as const, m })), ...reps.map((r) => ({ at: new Date(r.received_at), kind: "reply" as const, r })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());
  const ppl = (g.people ?? []).slice(0, Math.max(g.seats_given, g.plus_ones + 1));
  return (
    <>
      <p><a href={`/e/${token}`}>← Back to the board</a></p>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}><h1 style={{ margin: 0 }}>{g.name || g.guest_id}</h1><span className="chip neutral">{g.guest_id}</span>{g.vip && <VipChip />}<StatusChip state={state} /></div>
      <p className="mute">[{ev.event_id}] {ev.event_name}</p>
      <div className="card"><h2>Seat decision</h2><p style={{ marginBottom: 6 }}><b>{g.seats_given}</b> seat{g.seats_given === 1 ? "" : "s"}. {seatReason(g, !running)}</p>
        {g.reply_status === "coming" && <p className="small" style={{ margin: 0 }}>{g.plus_ones_stated ? `${g.plus_ones} plus-one${g.plus_ones === 1 ? "" : "s"} named.` : "Plus-ones not stated (counted as none)."} {ppl.length > 0 && <>Diets: {ppl.map((p: any, i: number) => `${i === 0 ? "guest" : `plus-one ${i}`}: ${DIET[p.diet]}${p.allergy ? ` (allergy: ${p.allergy})` : ""}`).join("; ")}.</>}</p>}
        <p className="small mute">Reminders {g.reminders_sent}, clarifying emails {g.clarify_sent}.</p>
        <details><summary>Show email address</summary><p className="small">{g.email}</p></details>
      </div>
      {reviews.filter((r) => r.status === "open").length > 0 && <div className="banner warn"><b>Needs review.</b><span>{reviews.filter((r) => r.status === "open").map((r) => r.reason).join("; ")}. Mark it seen on the <a href={`/e/${token}?tab=alerts`}>Alerts</a> tab.</span></div>}
      <div className="card"><h2>Everything that happened</h2>
        {items.length === 0 ? <p className="mute">Nothing yet.</p> : <ul className="timeline-v">{items.map((it, i) => it.kind === "mail" ? (
          <li key={i}><b>{KIND[it.m.kind] ?? it.m.kind}{it.m.kind === "reminder" ? ` ${it.m.sequence}` : ""}</b> <span className="chip info">{it.m.status}</span> <span className="small mute num">{fmt(it.at)}</span><details><summary className="small">Read the email</summary><b className="small">{it.m.subject}</b><pre>{it.m.body}</pre></details></li>
        ) : (
          <li key={i}><b>Reply received</b> <span className="chip neutral">{it.r.outcome ?? it.r.kind}</span> <span className="small mute num">{fmt(it.at)}</span>
            <p className="small mute" style={{ margin: "4px 0 0" }}>What the guest wrote</p><pre>{it.r.body}</pre>
            <p className="small mute" style={{ margin: "4px 0 0" }}>What was understood</p>
            {it.r.parsed ? <ReadResult p={it.r.parsed} /> : <p className="small">Not read by the AI. Decided by rules: {it.r.kind}.</p>}{it.r.error && <p className="small mute">{it.r.error}</p>}</li>
        ))}</ul>}
      </div>
    </>
  );
}

function ReadResult({ p }: { p: any }) {
  return (
    <ul className="small" style={{ margin: "4px 0 0", paddingLeft: 18 }}>
      <li>Answer: <b>{p.attendance === "coming" ? "coming" : p.attendance === "declined" ? "not coming" : p.attendance === "opted_out" ? "asked not to be contacted" : "unclear"}</b></li>
      <li>Plus-ones: <b>{p.plus_ones === null ? "not stated" : p.plus_ones}</b></li>
      {p.people?.length > 0 && <li>Diets: {p.people.map((x: any, i: number) => `${i === 0 ? "guest" : `plus-one ${i}`}: ${DIET[x.diet]}${x.allergy ? ` (allergy: ${x.allergy})` : ""}`).join("; ")}</li>}
      {p.allergy_unclear && <li><b>An allergy was mentioned but is unclear: please check with the guest.</b></li>}{p.speaks_for_others && <li><b>This reply seems to speak for other guests: not counted.</b></li>}
    </ul>
  );
}

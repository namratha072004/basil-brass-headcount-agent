import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { loadDashboard } from "@/lib/engine/dashboard";
import { eventByToken } from "@/lib/engine/host";
import { fmtDT, hostTz } from "@/lib/tz";
import { decisionLabel, reasonFor } from "@/lib/logic/reason";
import MaskedText from "@/components/MaskedText";
import CopyButton from "@/components/CopyButton";
import Tile from "@/components/Tile";
import ModeBadge from "@/components/ModeBadge";
import { holdAction, startApprovalAction } from "../actions";

export const dynamic = "force-dynamic";
const DIET: Record<string, string> = { veg: "Veg", non_veg: "Non-veg", jain: "Jain", not_stated: "Not stated" };

export default async function Report({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params; const tz = await hostTz();
  const sql = await getDb(); const ev = await eventByToken(sql, token); if (!ev) notFound();
  const d = await loadDashboard(sql, ev, new Date()); const closed = ev.status !== "running";
  const by = (l: string) => d.rows.filter((g: any) => decisionLabel(g) === l);
  const seated = by("Seated"), notComing = by("Not coming"), waitlisted = by("Waitlisted"), never = by("Never replied"), unclear = by("Unclear");
  const silentVips = d.rows.filter((g: any) => g.vip && ["no_reply", "unclear"].includes(g.reply_status));
  const finalMail = d.mailbox.find((x: any) => x.kind === "final_headcount");
  const approvalLink = finalMail ? /https?:\/\/\S+\/approve\?t=\S+/.exec(finalMail.body)?.[0] : null;
  const dry = ev.email_mode === "dry_run";
  return (
    <>
      <p><a href={`/e/${token}`}>← back to the event</a> · <a href={`/e/${token}/report.csv`} data-testid="csv-export">Export CSV</a> · <a href={`/e/${token}/attendance.xlsx`} data-testid="xlsx-export">Download Excel</a></p>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}><h1 style={{ margin: 0 }}>{ev.event_name} <span className="chip neutral">[{ev.event_id}]</span></h1><ModeBadge mode={ev.email_mode} /><span className={`chip ${closed ? "success" : "info"}`}>{closed ? "Window closed" : "Window open: preview"}</span></div>
      <p className="mute small" style={{ marginTop: 6 }}>Report generated {fmtDT(new Date(), tz)}. {closed ? "Final numbers." : "A preview of what the numbers would be if the window closed now."}</p>

      <section className="card" aria-labelledby="h-total"><h2 id="h-total">Headcount</h2>
        <p className="bignum num" data-testid="report-total">{d.tally.total}</p><p className="mute small" style={{ margin: "4px 0 12px" }}>{closed ? "Final headcount" : "Headcount so far"} (people with a seat, plus-ones included) · capacity {ev.venue_capacity}</p>
        <div className="row"><Tile value={seated.length} label="Seated" /><Tile value={notComing.length} label="Not coming" /><Tile value={waitlisted.length} label="Waitlisted" /><Tile value={never.length + unclear.length} label="Never replied / unclear" /></div>
      </section>

      <div className="grid2">
        <section className="card" aria-labelledby="h-diet" style={{ margin: 0 }}><h2 id="h-diet">Dietary counts</h2>
          <p style={{ margin: 0 }}>Veg {d.tally.diets.veg} · Non-veg {d.tally.diets.non_veg} · Jain {d.tally.diets.jain} · Not stated {d.tally.diets.not_stated}</p>
          <p className="small mute" style={{ marginBottom: 0 }}>{d.tally.allergies.length ? d.tally.allergies.map((a: any) => `Allergy (${a.text}): ${a.count}`).join(" · ") : "No allergies recorded for seated guests."}</p></section>
        <section className="card" aria-labelledby="h-vipn" style={{ margin: 0 }}><h2 id="h-vipn">VIPs who never replied</h2>
          {silentVips.length === 0 ? <p className="mute" style={{ margin: 0 }}>None.</p> : <><ul style={{ margin: 0 }}>{silentVips.map((g: any) => <li key={g.id}><b>{g.guest_id}</b> {g.name}</li>)}</ul><p className="small mute" style={{ marginBottom: 0 }}>Not counted in the headcount. {closed ? "The host was alerted by a separate ESCALATION email." : "Two seats each are held until the window closes."}</p></>}</section>
      </div>

      <section className="card" aria-labelledby="h-wl"><h2 id="h-wl">Waitlist</h2>
        {waitlisted.length === 0 && !seated.some((g: any) => g.waitlisted_plus_ones > 0) ? <p className="mute" style={{ margin: 0 }}>Nobody is waitlisted.</p> : <ul style={{ margin: 0 }}>{waitlisted.map((g: any) => <li key={g.id}><b>{g.guest_id}</b> {g.name} (whole group)</li>)}{seated.filter((g: any) => g.waitlisted_plus_ones > 0).map((g: any) => <li key={g.id}><b>{g.guest_id}</b> {g.name}: {g.waitlisted_plus_ones} plus-one(s) waitlisted</li>)}</ul>}</section>

      <section className="card" aria-labelledby="h-pg"><h2 id="h-pg">Every guest and why</h2>
        <div className="tablewrap" tabIndex={0} role="region" aria-label="Per-guest table, scrollable"><table><thead><tr><th>ID</th><th>Name</th><th>VIP</th><th>Decision</th><th>Seats</th><th>Diet</th><th>Why</th></tr></thead>
          <tbody>{d.rows.map((g: any) => <tr key={g.id}><td className="num">{g.guest_id}</td><td><a href={`/e/${token}/g/${g.guest_id}`}>{g.name}</a></td><td>{g.vip ? "VIP" : ""}</td><td>{decisionLabel(g)}</td><td className="num">{g.seats_given}</td><td className="small">{(g.people ?? []).slice(0, g.seats_given).map((p: any) => DIET[p.diet] + (p.allergy ? ` (${p.allergy})` : "")).join(", ") || "–"}</td><td className="small">{reasonFor(g, closed)}</td></tr>)}</tbody></table></div>
        <p className="small mute">Email addresses are not shown. Use Export CSV for a spreadsheet copy.</p></section>

      <section className="card" aria-labelledby="h-fm"><h2 id="h-fm">The Final headcount email</h2>
        {finalMail ? <><p className="small mute" style={{ marginTop: 0 }}>Exactly what was sent to the host ({finalMail.status}).</p><b>{finalMail.subject}</b><MaskedText text={finalMail.body} /><CopyButton text={finalMail.body} label="Copy the email" /></> : <p className="mute" style={{ margin: 0 }}>Not sent yet. It goes to the host when the window closes.</p>}</section>

      <section className="card" aria-labelledby="h-ap"><h2 id="h-ap">Caterer approval</h2>
        <p style={{ marginTop: 0 }}>The caterer gets ONE email with the total headcount only ({d.tally.total}), and only after you approve.</p>
        {ev.status === "approved" ? <div className="banner ok"><b>Approved.</b><span>{d.approval?.caterer_sent_at ? `Sent ${fmtDT(d.approval.caterer_sent_at, tz)}.` : "Queued."} Locked.</span></div>
          : ev.status === "closed" ? <div className="tools">
              {approvalLink && dry ? <a className="btn" href={approvalLink}>Approve and send to caterer</a> : <form action={startApprovalAction} style={{ margin: 0 }}><input type="hidden" name="token" value={token} /><button data-testid="report-approve">Approve and send to caterer</button></form>}
              <form action={holdAction} className="tools" style={{ margin: 0 }}><input type="hidden" name="token" value={token} /><input type="hidden" name="held" value={d.approval?.held ? "0" : "1"} /><label className="sr-only" htmlFor="hold-note">Hold note</label><input id="hold-note" name="note" placeholder="Hold note (optional)" /><button className="sec">{d.approval?.held ? "Release hold" : "Hold"}</button></form>
              {silentVips.length > 0 && <p className="small" style={{ flexBasis: "100%", margin: 0 }}>A silent VIP is open: you must tick the acknowledgement on the next page before you can approve.</p>}</div>
          : <p className="mute" style={{ margin: 0 }}>Approval opens when the window closes.</p>}</section>
    </>
  );
}

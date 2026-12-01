import { palette, GUEST_STATES, type GuestState } from "@/design/tokens";
import StatusChip, { VipChip } from "@/components/StatusChip";
import Tile from "@/components/Tile";
import SeatBar from "@/components/SeatBar";
import Funnel from "@/components/Funnel";
import TimelineBar from "@/components/TimelineBar";
import ModeBadge from "@/components/ModeBadge";
import { timelineMarks } from "@/lib/logic/timeline";

export const metadata = { title: "Design: Basil & Brass" };
const t = (d: Date) => d.toLocaleTimeString("en-GB", { timeZone: "UTC", hour12: false, hour: "2-digit", minute: "2-digit" }) + " UTC";

export default function Design() {
  const start = new Date("2026-12-01T10:00:00Z");
  const mid = new Date(start.getTime() + 17 * 60_000);
  return (
    <>
      <h1>Design gallery</h1>
      <p className="mute">Tokens, statuses, tiles, the timeline and every empty state, with real data (the 15 VIPs and capacity 50 scenario). Every status has a colour, an icon and a text label.</p>
      <section className="card"><h2>Colour tokens</h2><div className="row">{Object.entries(palette).map(([k, v]) => <div key={k} className="tile" style={{ flex: "1 1 120px" }}><span style={{ display: "block", height: 28, background: v, border: "1px solid var(--line)", borderRadius: 4, marginBottom: 6 }} /><b className="small">{k}</b><div className="small mute">{v}</div></div>)}</div></section>
      <section className="card"><h2>Type</h2><p className="num" style={{ fontSize: 44, margin: 0, fontWeight: 600 }}>Fraunces 128</p><p>Inter for the interface. Base size 15.5 px with generous line height.</p></section>
      <section className="card"><h2>Mode badge</h2><div className="tools"><ModeBadge mode="dry_run" /><ModeBadge mode="live" /></div></section>
      <section className="card"><h2>Guest status vocabulary</h2><div className="tablewrap" tabIndex={0} role="region" aria-label="Status table, scrollable"><table><thead><tr><th>Live status</th><th>Final list label</th></tr></thead><tbody>{(Object.keys(GUEST_STATES) as GuestState[]).map((k) => <tr key={k}><td><StatusChip state={k} /></td><td><code>{GUEST_STATES[k].final}</code></td></tr>)}</tbody></table></div><p className="mute small">Unclear after one clarifying email shows NO_REPLY; opted out shows DECLINED. The live label and the final label are kept as two separate fields.</p><div className="tools"><VipChip /></div></section>
      <section className="card"><h2>Tiles and seat bar (15 VIPs, capacity 50)</h2><div className="row"><Tile value={50} label="Capacity" /><Tile value={30} label="Reserved for VIPs (2 each)" /><Tile value={22} label="Confirmed (with plus-ones)" /><Tile value={3} label="Waitlisted guests" /><Tile value={0} label="Open seats" /><Tile value={22} label="Headcount so far" accent /></div><div style={{ marginTop: 12 }}><SeatBar vip={30} other={20} open={0} capacity={50} /></div></section>
      <section className="card"><h2>Reply funnel</h2><Funnel f={{ invited: 36, replied: 24, coming: 17, declined: 4, onHold: 2, noReply: 12, optedOut: 1, waitlisted: 3 }} /></section>
      <section className="card"><h2>Timeline at three different gaps and windows</h2>{([[15, 45], [20, 60], [5, 10]] as const).map(([g, w]) => <div key={`${g}-${w}`}><h3>Gap {g} / window {w}</h3><TimelineBar marks={timelineMarks(start, g, w)} fmt={t} now={mid} startedAt={start} windowMin={w} closed={false} /></div>)}<h3>Closed</h3><TimelineBar marks={timelineMarks(start, 15, 45)} fmt={t} now={mid} startedAt={start} windowMin={45} closed /></section>
      <section className="card"><h2>Banners</h2><div className="banner info"><b>Dry run.</b><span>Emails are written to the Mailbox. None are sent.</span></div><div className="banner warn"><b>Needs review.</b><span>2 items need you.</span></div><div className="banner bad"><b>Not accepted.</b><span>Nothing was sent to any guest.</span></div><div className="banner ok"><b>Approved.</b><span>One email with the total headcount was sent.</span></div></section>
      <section className="card"><h2>Empty states</h2><div className="grid2"><div className="card flat" style={{ margin: 0 }}><h3>Needs you</h3><p className="mute">Nothing needs you right now.</p></div><div className="card flat" style={{ margin: 0 }}><h3>Latest activity</h3><p className="mute">No activity yet.</p></div><div className="card flat" style={{ margin: 0 }}><h3>Mailbox</h3><p className="mute">No emails yet.</p></div><div className="card flat" style={{ margin: 0 }}><h3>Your events</h3><p className="mute">No events yet. Upload a file and it appears here.</p></div></div></section>
    </>
  );
}

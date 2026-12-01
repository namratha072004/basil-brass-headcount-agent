"use client";
import { useMemo, useState } from "react";
import { GUEST_STATES, type GuestState } from "@/design/tokens";
import StatusChip, { VipChip } from "./StatusChip";

export interface GuestRow {
  guestId: string; name: string; vip: boolean; state: GuestState; finalLabel: string; seats: number; plusOnes: string; diets: string;
  lastEvent: string; reminders: string; next: string; flags: string[]; needsMe: boolean; href: string; sortTime: number;
}
type Key = "guestId" | "name" | "state" | "seats" | "sortTime";

/** Guest table: search, filter, sort, CSV export. Never shows an email address (privacy: shown only inside the guest page). */
export default function GuestTable({ rows, eventId }: { rows: GuestRow[]; eventId: string }) {
  const [q, setQ] = useState(""); const [st, setSt] = useState("all"); const [vipOnly, setVipOnly] = useState(false); const [needs, setNeeds] = useState(false);
  const [key, setKey] = useState<Key>("guestId"); const [dir, setDir] = useState<1 | -1>(1);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return rows
      .filter((r) => (!t || r.name.toLowerCase().includes(t) || r.guestId.toLowerCase().includes(t)) && (st === "all" || r.state === st) && (!vipOnly || r.vip) && (!needs || r.needsMe))
      .sort((a, b) => { const x = a[key], y = b[key]; return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * dir; });
  }, [rows, q, st, vipOnly, needs, key, dir]);
  const sortBy = (k: Key) => { if (k === key) setDir((d) => (d === 1 ? -1 : 1)); else { setKey(k); setDir(1); } };
  const th = (k: Key, label: string) => <th scope="col" aria-sort={key === k ? (dir === 1 ? "ascending" : "descending") : "none"}><button type="button" onClick={() => sortBy(k)}>{label}{key === k ? (dir === 1 ? " ▲" : " ▼") : ""}</button></th>;
  function csv() {
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [["Guest ID", "Name", "VIP", "Status", "Final label", "Seats", "Diets"].join(","), ...shown.map((r) => [r.guestId, r.name, r.vip ? "Yes" : "No", GUEST_STATES[r.state].label, r.finalLabel, r.seats, r.diets].map(esc).join(","))];
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" })); a.download = `${eventId}-guests.csv`; a.click();
  }
  const states = [...new Set(rows.map((r) => r.state))];
  return (
    <div>
      <div className="tools" role="search">
        <label className="sr-only" htmlFor="gq">Search guests by name or ID</label><input id="gq" type="search" placeholder="Search name or ID" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="sr-only" htmlFor="gs">Filter by status</label>
        <select id="gs" value={st} onChange={(e) => setSt(e.target.value)}><option value="all">All statuses</option>{states.map((s) => <option key={s} value={s}>{GUEST_STATES[s].label}</option>)}</select>
        <label className="inline"><input type="checkbox" checked={vipOnly} onChange={(e) => setVipOnly(e.target.checked)} /> VIPs only</label>
        <label className="inline"><input type="checkbox" checked={needs} onChange={(e) => setNeeds(e.target.checked)} /> Needs me</label>
        <span className="small mute">{shown.length} of {rows.length}</span>
        <button type="button" className="sec" onClick={csv} style={{ marginLeft: "auto" }}>Export CSV</button>
      </div>
      <div className="tablewrap" tabIndex={0} role="region" aria-label="Guest table, scrollable">
        <table>
          <caption className="sr-only">Guests of {eventId}</caption>
          <thead><tr>{th("guestId", "ID")}{th("name", "Name")}<th scope="col">VIP</th>{th("state", "Status")}{th("seats", "Seats")}<th scope="col">Diet</th>{th("sortTime", "Last event")}<th scope="col">Reminders</th><th scope="col">Next action</th><th scope="col">Flags</th></tr></thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.guestId}>
                <td>{r.guestId}</td><td><a href={r.href}>{r.name || "(no name)"}</a></td><td>{r.vip ? <VipChip /> : ""}</td><td><StatusChip state={r.state} /></td>
                <td><b className="num">{r.seats}</b>{r.plusOnes && <div className="small mute">{r.plusOnes}</div>}</td><td className="small">{r.diets || "–"}</td><td className="small">{r.lastEvent}</td><td className="small">{r.reminders}</td><td className="small">{r.next}</td>
                <td>{r.flags.map((f) => <span key={f} className="chip warning" style={{ marginRight: 4 }}><i aria-hidden="true">⚑</i>{f}</span>)}</td>
              </tr>
            ))}
            {shown.length === 0 && <tr><td colSpan={10} className="mute">No guest matches this filter.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

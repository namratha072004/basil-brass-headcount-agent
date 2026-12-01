import { getDb } from "@/lib/db";
import { spend, thresholds } from "@/lib/cost";
import { fmtDT, hostTz } from "@/lib/tz";

export const dynamic = "force-dynamic";

export default async function Cost() {
  const tz = await hostTz();
  const sql = await getDb();
  const s = await spend(sql); const t = thresholds();
  const calls = await sql.query<any>("select * from llm_calls order by created_at desc limit 25");
  const pct = Math.min(100, (s.month / t.monthBudget) * 100);
  const killed = s.today >= t.killDay, alert = s.today >= t.alertDay;
  return (
    <>
      <h1>AI cost and burn</h1>
      <p className="mute">All three thresholds are <b>ASSUMED</b> (Mihir&apos;s example scale: alert Rs 1,000/day, kill Rs 10,000/day, monthly budget 30 x the alert). They live in env vars.</p>
      {killed && <div className="banner bad"><b>KILL SWITCH ON.</b> AI calls are stopped. Replies go to &quot;needs host review&quot; and the host is told.</div>}
      {!killed && alert && <div className="banner warn"><b>Alert:</b> today&apos;s AI spend passed Rs {t.alertDay}.</div>}
      <div className="card"><div className="row">
        <div className="stat"><b>Rs {s.today.toFixed(2)}</b>spend today (alert {t.alertDay}, kill {t.killDay})</div>
        <div className="stat"><b>Rs {s.month.toFixed(2)}</b>spend this month (budget {t.monthBudget})</div>
        <div className="stat"><b>{s.calls}</b>calls · {s.in_tokens} in / {s.out_tokens} out tokens</div></div>
        <p>Burn meter: {pct.toFixed(2)}% of the monthly budget</p><div className="meter"><div style={{ width: `${Math.max(pct, 0.5)}%`, background: pct > 80 ? "var(--bad)" : "var(--ok)" }} /></div></div>
      <div className="card"><h2>Latest calls</h2><table><thead><tr><th>When</th><th>Model</th><th>In</th><th>Out</th><th>Rs</th><th>OK</th><th>Error</th></tr></thead><tbody>{calls.map((c) => <tr key={c.id}><td>{fmtDT(c.created_at, tz)}</td><td>{c.model}</td><td>{c.input_tokens}</td><td>{c.output_tokens}</td><td>{Number(c.cost_inr).toFixed(4)}</td><td>{c.ok ? "yes" : "NO"}</td><td><small>{c.error}</small></td></tr>)}</tbody></table></div>
    </>
  );
}

import { getDb } from "@/lib/db";
import { spend, thresholds } from "@/lib/cost";
import { fmtDT, hostTz } from "@/lib/tz";
import Tile from "@/components/Tile";

export const dynamic = "force-dynamic";

export default async function Cost() {
  const tz = await hostTz(); const sql = await getDb();
  const s = await spend(sql); const t = thresholds();
  const calls = await sql.query<any>("select * from llm_calls order by created_at desc limit 25");
  const pct = Math.min(100, (s.month / t.monthBudget) * 100);
  const killed = s.today >= t.killDay, alert = s.today >= t.alertDay;
  return (
    <>
      <h1>AI cost</h1>
      <p className="mute">The AI only reads guest replies. The alert, stop and monthly limits below are <b>assumed</b> figures that live in the settings (alert Rs {t.alertDay}/day, stop Rs {t.killDay}/day, monthly budget Rs {t.monthBudget}).</p>
      {killed && <div className="banner bad" role="alert"><b>Stopped.</b><span>The daily limit was reached. AI calls are off. Replies go to &quot;needs review&quot; and the host is told.</span></div>}
      {!killed && alert && <div className="banner warn"><b>Alert.</b><span>Today&apos;s AI spend passed Rs {t.alertDay}.</span></div>}
      <div className="card"><div className="row"><Tile value={`Rs ${s.today.toFixed(2)}`} label={`Spend today (alert ${t.alertDay}, stop ${t.killDay})`} /><Tile value={`Rs ${s.month.toFixed(2)}`} label={`Spend this month (budget ${t.monthBudget})`} /><Tile value={s.calls} label={`Calls · ${s.in_tokens} in / ${s.out_tokens} out tokens`} /></div>
        <p>Burn meter: {pct.toFixed(2)}% of the monthly budget</p><div className="meter" role="img" aria-label={`${pct.toFixed(1)} percent of the monthly budget used`}><div style={{ width: `${Math.max(pct, 0.5)}%`, background: pct > 80 ? "var(--danger)" : "var(--basil-700)" }} /></div></div>
      <div className="card"><h2>Latest calls</h2><div className="tablewrap" tabIndex={0} role="region" aria-label="AI calls, scrollable"><table><thead><tr><th>When</th><th>Model</th><th>In</th><th>Out</th><th>Rs</th><th>OK</th><th>Error</th></tr></thead><tbody>{calls.map((c) => <tr key={c.id}><td className="small num">{fmtDT(c.created_at, tz)}</td><td>{c.model}</td><td>{c.input_tokens}</td><td>{c.output_tokens}</td><td>{Number(c.cost_inr).toFixed(4)}</td><td>{c.ok ? "yes" : <span className="chip danger">no</span>}</td><td className="small">{c.error}</td></tr>)}{calls.length === 0 && <tr><td colSpan={7} className="mute">No AI calls yet.</td></tr>}</tbody></table></div></div>
    </>
  );
}

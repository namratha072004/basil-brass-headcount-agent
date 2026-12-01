import { getDb } from "@/lib/db";
import { loadHealth, type Level } from "@/lib/engine/health";
import { fmtDT, hostTz } from "@/lib/tz";

export const dynamic = "force-dynamic";
export const metadata = { title: "System health: Basil & Brass" };
const LABEL: Record<Level, string> = { ok: "Operational", warn: "Operational with notes", bad: "Problem" };
const TONE: Record<Level, string> = { ok: "success", warn: "warning", bad: "danger" };

export default async function Health() {
  const tz = await hostTz(); let sql = null; try { sql = await getDb(); } catch { /* shown as down */ }
  const h = await loadHealth(sql); const at = (iso: string | null) => (iso ? fmtDT(iso, tz) : "never");
  const Dot = ({ l }: { l: Level }) => <span aria-hidden="true" className={`dot ${l}`} style={{ boxShadow: "0 0 0 1px var(--line)" }} />;
  return (
    <>
      <h1>System health</h1>
      <p><span className={`chip ${TONE[h.status]}`}>{LABEL[h.status]}</span> <span className="small mute">Checked {fmtDT(h.checkedAt, tz)}. Refresh the page to check again. <a href="/api/health">Raw JSON</a></span></p>
      <div className="hgrid">
        <section className="card" aria-labelledby="h-db"><h2 id="h-db"><Dot l={h.database.level} /> Database</h2>
          <dl className="kv"><dt>Status</dt><dd>{h.database.ok ? "Online" : "Down"}</dd><dt>Provider</dt><dd>{h.database.provider}</dd><dt>Response time</dt><dd>{h.database.ms} ms</dd></dl>{h.database.error && <p className="small" role="alert">{h.database.error}</p>}</section>
        <section className="card" aria-labelledby="h-em"><h2 id="h-em"><Dot l={h.email.level} /> Email delivery</h2>
          <dl className="kv"><dt>Mode</dt><dd>{h.email.mode === "live" ? "Live (real Gmail)" : "Demo (nothing is sent)"}</dd><dt>Gmail connected</dt><dd>{h.email.gmailConnected ? "Yes" : "No"}</dd><dt>Allowed recipients</dt><dd>{h.email.allowlist === "empty" ? "None set" : h.email.allowlist === "everyone" ? "Everyone (*)" : h.email.allowlist}</dd></dl>
          {h.email.mode === "live" && h.email.allowlist === "empty" && <p className="small" role="alert"><b>No allowed recipients are set, so live mode sends nothing.</b> Set ALLOWED_RECIPIENTS in Vercel.</p>}</section>
        <section className="card" aria-labelledby="h-ai"><h2 id="h-ai"><Dot l={h.reader.level} /> Reply understanding (the only AI)</h2>
          <dl className="kv"><dt>Reader</dt><dd>{h.reader.provider === "mock" ? "Keyword rules (testing only)" : "Gemini, strict JSON"}</dd><dt>Key configured</dt><dd>{h.reader.keyConfigured ? "Yes" : "No"}</dd><dt>AI calls</dt><dd>{h.reader.callsAllowed ? "Allowed" : "Stopped by the cost kill switch"}</dd></dl>
          {!h.reader.callsAllowed && <p className="small" role="alert">{h.reader.reason} Replies go to host review.</p>}</section>
        <section className="card" aria-labelledby="h-in"><h2 id="h-in"><Dot l="ok" /> Inbound replies</h2>
          <dl className="kv"><dt>Last reply received</dt><dd>{at(h.inbound.lastReceived)}</dd><dt>Waiting to be read</dt><dd>{h.inbound.unprocessed}</dd></dl></section>
        <section className="card" aria-labelledby="h-sc"><h2 id="h-sc"><Dot l="ok" /> Scheduler</h2>
          <dl className="kv"><dt>Running events</dt><dd>{h.scheduler.runningEvents}</dd><dt>Last email sent</dt><dd>{at(h.scheduler.lastEmailSent)}</dd></dl><p className="small mute" style={{ marginBottom: 0 }}>{h.scheduler.how}.</p></section>
        <section className="card" aria-labelledby="h-ob"><h2 id="h-ob"><Dot l={h.outbox.level} /> Outbox</h2>
          <dl className="kv"><dt>Queued</dt><dd>{h.outbox.queued}</dd><dt>Sent</dt><dd>{h.outbox.sent}</dd><dt>Failed</dt><dd>{h.outbox.failed}</dd><dt>Blocked (not on the allowed list)</dt><dd>{h.outbox.blocked}</dd><dt>Suppressed (declined or opted out)</dt><dd>{h.outbox.suppressed}</dd></dl>
          {(h.outbox.failed > 0 || h.outbox.blocked > 0) && <p className="small" style={{ marginBottom: 0 }}>Open <a href="/attention">Needs attention</a> to see which of your events are affected.</p>}</section>
      </div>
      <p className="small mute">This page shows counts only: no email addresses, no names, no keys.</p>
    </>
  );
}

// System health: what is working right now. Never returns a secret, an email address or a guest name.
import type { Sql } from "../db/sql";
import { allowlist } from "../email/allowlist";
import { emailMode } from "../email";
import { guardAllowsCall } from "../cost";
import { readerProvider } from "../reader";

const has = (...names: string[]) => names.every((n) => !!process.env[n]);
export type Level = "ok" | "warn" | "bad";

export async function loadHealth(sql: Sql | null) {
  const t0 = Date.now(); let db: { ok: boolean; ms: number; error?: string } = { ok: false, ms: 0 };
  try { if (sql) { await sql.query("select 1"); db = { ok: true, ms: Date.now() - t0 }; } } catch (e: any) { db = { ok: false, ms: Date.now() - t0, error: String(e?.message ?? e).slice(0, 120) }; }

  const mode = emailMode(); const al = allowlist();
  const gmailKeys = (!!process.env.GOOGLE_CLIENT_ID || !!process.env.GMAIL_CLIENT_ID) && (!!process.env.GOOGLE_CLIENT_SECRET || !!process.env.GMAIL_CLIENT_SECRET) && has("GMAIL_REFRESH_TOKEN", "GMAIL_SENDER_ADDRESS");
  const email = { mode, gmailConnected: gmailKeys, allowlist: al.empty ? "empty" : al.entries.includes("*") ? "everyone" : `${al.entries.length} entr${al.entries.length === 1 ? "y" : "ies"}` };
  const emailLevel: Level = mode === "live" ? (gmailKeys && !al.empty ? "ok" : "warn") : "ok";

  const provider = readerProvider(); const keyOk = provider === "mock" || has("GEMINI_API_KEY");
  let guard: { ok: boolean; reason?: string } = { ok: true };
  try { if (sql) { const g = await guardAllowsCall(sql); guard = g.ok ? { ok: true } : { ok: false, reason: g.reason }; } } catch { /* leave ok */ }
  const reader = { provider, keyConfigured: keyOk, callsAllowed: guard.ok, reason: guard.reason };
  const readerLevel: Level = !keyOk ? "bad" : !guard.ok ? "warn" : provider === "mock" ? "warn" : "ok";

  let counts = { queued: 0, sent: 0, failed: 0, blocked: 0, suppressed: 0 }, events = { running: 0, closed: 0, approved: 0 }, lastReply: string | null = null, unprocessed = 0, lastSent: string | null = null;
  if (sql && db.ok) {
    for (const r of await sql.query<any>("select status, count(*)::int n from outbox group by 1")) if (r.status in counts) (counts as any)[r.status] = r.n;
    for (const r of await sql.query<any>("select status, count(*)::int n from events group by 1")) if (r.status in events) (events as any)[r.status] = r.n;
    const [a] = await sql.query<any>("select max(received_at) as t, count(*) filter (where not processed)::int as u from inbound_replies"); lastReply = a?.t ? new Date(a.t).toISOString() : null; unprocessed = a?.u ?? 0;
    const [b] = await sql.query<any>("select max(sent_at) as t from outbox"); lastSent = b?.t ? new Date(b.t).toISOString() : null;
  }
  const outboxLevel: Level = counts.failed > 0 || counts.blocked > 0 ? "warn" : "ok";
  const overall: Level = !db.ok ? "bad" : [emailLevel, readerLevel, outboxLevel].includes("bad") ? "bad" : [emailLevel, readerLevel, outboxLevel].includes("warn") ? "warn" : "ok";
  return {
    status: overall, checkedAt: new Date().toISOString(), database: { ...db, provider: process.env.DATABASE_URL ? "Postgres (Neon)" : "Local PGlite", level: (db.ok ? "ok" : "bad") as Level },
    email: { ...email, level: emailLevel }, reader: { ...reader, level: readerLevel },
    inbound: { lastReceived: lastReply, unprocessed },
    scheduler: { how: "Vercel schedule every 15 minutes, plus an extra tick every 20 seconds while a dashboard is open, plus a tick on every upload and reply", runningEvents: events.running, lastEmailSent: lastSent },
    outbox: { ...counts, level: outboxLevel }, events,
  };
}
export type Health = Awaited<ReturnType<typeof loadHealth>>;

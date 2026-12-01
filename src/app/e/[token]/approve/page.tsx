import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { approvalContext } from "@/lib/engine/approve";
import { approveAction } from "../actions";

export const dynamic = "force-dynamic";
const MSG: Record<string, [string, string]> = {
  sent: ["ok", "Approved. ONE email with the total headcount was sent to the caterer."],
  already: ["info", "Already approved. Only one email was sent to the caterer; nothing more was sent."],
  needs_ack: ["bad", "Not approved: tick the acknowledgement about the open VIP escalation first."],
  held: ["warn", "Not approved: the headcount is on hold. Release the hold on the dashboard first."],
  bad_caterer_email: ["bad", "Not approved: type a valid caterer email address."],
  invalid_token: ["bad", "This approval link is not valid."],
  not_ready: ["warn", "The RSVP window has not closed yet."],
};

export default async function Approve({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ t?: string; r?: string }> }) {
  const { token } = await params; const { t = "", r } = await searchParams;
  const sql = await getDb();
  const c = await approvalContext(sql, token, t || null);
  if (!c) notFound();
  const m = r ? MSG[r] : null;
  if (!c.tokenOk) return <><h1>Approval</h1><div className="banner bad">{MSG.invalid_token![1]} Use the link in the Final headcount email.</div><p><a href={`/e/${token}`}>Back to the dashboard</a></p></>;
  const done = !!c.ap.approved_at;
  return (
    <>
      <p><a href={`/e/${token}`}>← back to the dashboard</a></p>
      <h1>[{c.ev.event_id}] Approve the headcount for the caterer</h1>
      {m && <div className={`banner ${m[0]}`}>{m[1]}</div>}
      {c.openEscalations.length > 0 && !done && <div className="banner bad" role="alert"><b>Open VIP escalation:</b> {c.openEscalations.map((e) => `${e.guest_id} (${e.name})`).join(", ")} gave no clear answer and is NOT in this number. Decide what to do about them before you approve.</div>}
      <div className="card"><h2>What the caterer will receive</h2>
        <p>One email, subject <b>[{c.ev.event_id}] Headcount</b>, containing only: <b>Headcount for {c.ev.event_name}: {done ? c.ap.total_sent : c.total}</b>. No names, no dietary detail.</p>
        <p className="mute">The dashboard has the full list. Dietary detail stays with you. This link works once.</p>
        {done ? <div className="banner ok">Approved {new Date(c.ap.approved_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}.</div> : c.ap.held ? <div className="banner warn">This headcount is on hold. Release the hold on the dashboard to approve.</div> : (
          <form action={approveAction}>
            <input type="hidden" name="token" value={token} /><input type="hidden" name="t" value={t} />
            {c.ev.caterer_email ? <p>Caterer address (from your file): <b>{c.ev.caterer_email}</b></p> : (<><label htmlFor="caterer">Caterer email address</label><input id="caterer" name="caterer" type="email" required placeholder="caterer@example.com" /></>)}
            {c.openEscalations.length > 0 && <label style={{ fontWeight: 400 }}><input type="checkbox" name="ack" /> I have read the open VIP escalation and I accept that these guests are not counted.</label>}
            <p><button>Approve and send to the caterer</button></p>
          </form>)}
      </div>
    </>
  );
}

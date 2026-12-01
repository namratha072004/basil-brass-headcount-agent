import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { audit } from "@/lib/engine/audit";
import { eventByToken } from "@/lib/engine/host";
import { fmtDT, hostTz } from "@/lib/tz";

export const dynamic = "force-dynamic";

export default async function GuestReplies({ params }: { params: Promise<{ token: string; guestId: string }> }) {
  const { token, guestId } = await params;
  const tz = await hostTz();
  const sql = await getDb();
  const ev = await eventByToken(sql, token);
  if (!ev) notFound();
  const [g] = await sql.query<any>("select g.*, c.name from guests g join guest_contacts c on c.guest_pk = g.id where g.event_pk = $1 and g.guest_id = $2", [ev.id, guestId]);
  if (!g) notFound();
  const reps = await sql.query<any>("select * from inbound_replies where guest_pk = $1 order by received_at", [g.id]);
  await audit(sql, ev.id, "info", "verify_open", `Host opened the reply view for ${guestId}`); // trust metric: how often the host verifies
  return (
    <>
      <p><a href={`/e/${token}`}>← back to the dashboard</a></p>
      <h1>{g.guest_id} · {g.name}</h1>
      <p className="mute">Recorded state: <b>{g.seat_status}</b> ({g.reply_status}), {g.seats_given} seat(s). Everything below is what the guest wrote and what the Reply Reader understood from it. Nothing is hidden.</p>
      {reps.length === 0 && <p>No reply yet.</p>}
      {reps.map((r) => (
        <div className="card" key={r.id}>
          <small>{fmtDT(r.received_at, tz)} · {r.kind} · outcome: <b>{r.outcome ?? "pending"}</b></small>
          <h2>What the guest wrote</h2><pre>{r.body}</pre>
          <h2>What was understood</h2>
          {r.parsed ? <pre>{JSON.stringify(r.parsed, null, 2)}</pre> : <p className="mute">Not read by the AI (rules decided: {r.kind}).</p>}
          {r.error && <p className="mute">{r.error}</p>}
        </div>))}
    </>
  );
}

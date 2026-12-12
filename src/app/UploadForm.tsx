"use client";
import { useRef, useState } from "react";

interface Summary { eventName: string; eventId: string; capacity: number; hostEmail: string; catererEmail: string | null; gap: number; window: number; guests: number; vips: number; reservedSeats: number; openSeats: number }
type Check = { valid: boolean; problems: string[]; warnings: string[]; summary?: Summary; summaries?: Summary[]; live?: { emailCount: number; firstAddresses: string[]; blockedCount?: number; allowlistEmpty?: boolean } | null };

const hhmm = (d: Date) => d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });

export default function UploadForm({ live }: { live: boolean }) {
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<string[] | null>(null);
  const [cancellable, setCancellable] = useState<{ event_id: string; token: string; name: string; status: string }[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const cancelOld = async (t: { event_id: string; token: string }) => {
    const r = await fetch("/api/events/cancel", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: t.token }) }); const j = await r.json();
    if (j.ok) { setCancellable((c) => c.filter((x) => x.token !== t.token)); setProblems(null); setNote(j.message + " Press the button below to start the new one."); setPhase(card ? "start" : "upload"); } else setProblems([j.message ?? "Could not cancel."]);
  };
  const [warnings, setWarnings] = useState<string[]>([]);
  const [card, setCard] = useState<Summary | null>(null);
  const [cards, setCards] = useState<Summary[]>([]);
  const totalGuests = cards.reduce((n, c) => n + c.guests, 0);
  const [liveInfo, setLiveInfo] = useState<Check["live"]>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<"upload" | "check" | "failed" | "start">("upload"); // the three visible steps
  const [hasFile, setHasFile] = useState(false);
  const [over, setOver] = useState(false);
  const clear = () => { setPhase("upload"); if (fileRef.current) fileRef.current.value = ""; setHasFile(false); setProblems(null); setWarnings([]); setCard(null); setCards([]); };

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget; const fd = new FormData(form);
    setBusy(true); setProblems(null); setNote(null); setCancellable([]); setPhase("check");
    try {
      const r = await fetch("/api/events", { method: "POST", body: fd }); const j = await r.json();
      if (j.status === "started" && j.path) { setPhase("start"); window.location.href = (j.events?.length ?? 1) > 1 ? "/events" : j.path; return; }
      setProblems(j.problems ?? j.errors ?? ["Upload failed"]); setCancellable(j.cancellable ?? []); setWarnings(j.warnings ?? []); setPhase("failed");
    } catch (err: any) { setProblems([`Could not reach the server: ${err.message}`]); }
    finally { setBusy(false); }
  }

  const now = new Date();
  return (
    <form className="card" onSubmit={submit} aria-label="Upload the guest file">
      <ol className="stepper" aria-label="Steps" data-testid="stepper">
        {([["1", "Upload", "upload"], ["2", "Check every row", "check"], ["3", "Start", "start"]] as const).map(([n, label, key]) => {
          const order = { upload: 1, check: 2, failed: 2, start: 3 }[phase]; const mine = Number(n);
          const cls = phase === "failed" && mine === 2 ? "error" : mine < order ? "done" : mine === order ? "active" : "";
          return <li key={key} className={cls} aria-current={mine === order ? "step" : undefined}><i>{cls === "done" ? "✓" : cls === "error" ? "!" : n}</i>{label}</li>;
        })}
      </ol>
      <label htmlFor="event-file">Excel file (.xlsx) with the sheets Guests and Event</label>
      <div className={`dropzone${over ? " over" : ""}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); if (fileRef.current && e.dataTransfer.files.length) { fileRef.current.files = e.dataTransfer.files; fileRef.current.dispatchEvent(new Event("change", { bubbles: true })); } }}>
      <input id="event-file" data-testid="event-file" name="file" type="file" accept=".xlsx" required ref={fileRef} onChange={(e) => { setPhase("upload"); setHasFile(!!e.target.files?.length); setCard(null); setCards([]); setLiveInfo(null); setProblems(null); setWarnings([]); }} />
      <p className="small mute" style={{ margin: "8px 0 0" }}>Drag the file here, or choose it. Excel (.xlsx) with the sheets Guests and Event.</p></div>
      {(hasFile || problems || card) && <p style={{ margin: "6px 0 0" }}><button type="button" className="sec" onClick={clear} data-testid="remove-file">Remove file and start over</button></p>}
      <p className="small mute" style={{ margin: 0 }}>Not sure what it looks like? <a href="/BasilBrass_Input_Template.xlsx">Download the template</a>.</p>
      <p className="small" style={{ margin: "4px 0 0" }}><span className={!live ? "badge dry" : "badge live"} data-testid="upload-mode">{!live ? "DEMO" : "LIVE"}</span> {!live ? "Live email is off on this server, so no real email will be sent." : "Real emails are sent as soon as the file is accepted."}</p>

      {problems && (
        <div className="banner bad" role="alert"><b>Not accepted.</b>
          <div><strong>Nothing was sent to any guest.</strong><ul>{problems.map((p, i) => <li key={i}>{p}</li>)}</ul>
            {cancellable.map((c) => <p key={c.token} style={{ margin: "10px 0 0" }}><button type="button" className="bad" data-testid="cancel-old" onClick={() => cancelOld(c)}>Cancel {c.event_id} ({c.name}) and use this file</button></p>)}</div></div>
      )}
      {note && (
        <div className="banner ok" role="status"><b>Done.</b><span>{note}</span></div>
      )}
      {warnings.length > 0 && <div className="banner warn"><b>Note.</b><ul>{warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></div>}



      <p style={{ marginBottom: 0 }}>
        <button disabled={busy} data-testid="upload-submit">{busy ? "Working…" : "Upload and start"}</button>
      </p>
    </form>
  );
}

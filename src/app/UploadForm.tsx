"use client";
import { useRef, useState } from "react";

interface Summary { eventName: string; eventId: string; capacity: number; hostEmail: string; catererEmail: string | null; gap: number; window: number; guests: number; vips: number; reservedSeats: number; openSeats: number }
type Check = { valid: boolean; problems: string[]; warnings: string[]; summary?: Summary; summaries?: Summary[]; live?: { emailCount: number; firstAddresses: string[]; blockedCount?: number; allowlistEmpty?: boolean } | null };

const hhmm = (d: Date) => d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });

export default function UploadForm({ live }: { live: boolean }) {
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<string[] | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [card, setCard] = useState<Summary | null>(null);
  const [cards, setCards] = useState<Summary[]>([]);
  const totalGuests = cards.reduce((n, c) => n + c.guests, 0);
  const [demo, setDemo] = useState(false); // owner decision: live is the default where the server is live; Demo is an option
  const [liveInfo, setLiveInfo] = useState<Check["live"]>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<"upload" | "check" | "failed" | "start">("upload"); // the three visible steps
  const [hasFile, setHasFile] = useState(false);
  const [over, setOver] = useState(false);
  const clear = () => { setPhase("upload"); if (fileRef.current) fileRef.current.value = ""; setHasFile(false); setProblems(null); setWarnings([]); setCard(null); setCards([]); };
  const real = live && !demo; // real emails: the host must see the file summary and confirm once

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget; const fd = new FormData(form);
    setBusy(true); setProblems(null); setPhase("check");
    try {
      if (real && !card) { // step 1 (live only): validate, show the card, start nothing
        const r = await fetch("/api/events/validate", { method: "POST", body: fd }); const j: Check = await r.json();
        setWarnings(j.warnings ?? []);
        if (!j.valid) { setProblems(j.problems); setPhase("failed"); return; }
        setCards(j.summaries ?? [j.summary!]); setCard(j.summary!); setLiveInfo(j.live ?? null); setPhase("start"); return;
      }
      const r = await fetch("/api/events", { method: "POST", body: fd }); const j = await r.json();
      if (j.status === "started" && j.path) { setPhase("start"); window.location.href = (j.events?.length ?? 1) > 1 ? "/events" : j.path; return; }
      setProblems(j.problems ?? j.errors ?? ["Upload failed"]); setWarnings(j.warnings ?? []); setPhase("failed");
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
      <p className="small mute" style={{ margin: "6px 0 0" }}>Choose the file, or drag it onto this box. Excel (.xlsx), sheets Guests and Event.</p></div>
      {(hasFile || problems || card) && <p style={{ margin: "6px 0 0" }}><button type="button" className="sec" onClick={clear} data-testid="remove-file">Remove file and start over</button></p>}
      <p className="small mute">Not sure what it looks like? <a href="/BasilBrass_Input_Template.xlsx">Download the template</a>.</p>
      <label className="inline"><input type="checkbox" name="demo" checked={demo || !live} disabled={!live} onChange={(e) => { setDemo(e.target.checked); setCard(null); setCards([]); setLiveInfo(null); }} /> Demo mode: do NOT send real emails. Emails are only shown in the Emails tab and replies are typed in.{!live ? " Live email is switched off on this server, so this is always a demo." : " Leave it unticked to send real emails: you will see how many and to whom, and confirm once, before anything goes out."}</label>
      <p className="small" style={{ margin: "4px 0 0" }}><span className={demo || !live ? "badge dry" : "badge live"} data-testid="upload-mode">{demo || !live ? "DEMO" : "LIVE"}</span> {demo || !live ? "No real email will be sent." : "Real emails will be sent after you confirm."}</p>

      {problems && (
        <div className="banner bad" role="alert"><b>Not accepted.</b>
          <div><strong>Nothing was sent to any guest.</strong><ul>{problems.map((p, i) => <li key={i}>{p}</li>)}</ul></div></div>
      )}
      {warnings.length > 0 && <div className="banner warn"><b>Note.</b><ul>{warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></div>}

      {card && (<>
        {cards.length > 1 && <p className="small"><b>This file holds {cards.length} events.</b> Each one starts on its own.</p>}
        {cards.map((card) => (
        <div className="card" key={card.eventId} style={{ background: "var(--paper)" }} data-testid="validation-card">
          <h2 style={{ marginTop: 0 }}>{card.eventName} <span className="chip neutral">[{card.eventId}]</span></h2>
          <div className="row">
            <div className="tile"><span className="v num">{card.guests}</span><span className="l">Guests</span></div><div className="tile"><span className="v num">{card.capacity}</span><span className="l">Capacity</span></div>
            <div className="tile"><span className="v num">{card.vips}</span><span className="l">VIPs</span></div><div className="tile"><span className="v num">{card.reservedSeats}</span><span className="l">Seats reserved for VIPs</span></div><div className="tile"><span className="v num">{card.openSeats}</span><span className="l">Open seats</span></div>
          </div>
          <p className="small" style={{ marginBottom: 0 }}>Host: <b>{card.hostEmail}</b>{card.catererEmail ? <> · Caterer: <b>{card.catererEmail}</b></> : " · Caterer address: you type it when you approve"}</p>
          <p className="small mute" style={{ marginBottom: 0 }}>If you start now: invitations at {hhmm(now)}, a reminder every {card.gap} min (at most two, only before the window closes), window closes at {hhmm(new Date(now.getTime() + card.window * 60_000))} ({card.window} min).</p>
        </div>
        ))}
          <label className="inline"><input type="checkbox" required data-testid="confirm-live" /> I confirm: {liveInfo?.emailCount ?? totalGuests} real email{(liveInfo?.emailCount ?? totalGuests) === 1 ? "" : "s"} will be sent{liveInfo?.firstAddresses?.length ? <>, starting with <b>{liveInfo.firstAddresses.join(", ")}</b>{(liveInfo.emailCount > 3) ? ` and ${liveInfo.emailCount - 3} more` : ""}</> : ""}. They cannot be recalled.{liveInfo?.allowlistEmpty ? <b> ALLOWED_RECIPIENTS is empty: nothing will be sent.</b> : liveInfo?.blockedCount ? <b> {liveInfo.blockedCount} of them are not on ALLOWED_RECIPIENTS and will be blocked.</b> : null}</label>
      </>)}

      <p style={{ marginBottom: 0 }}>
        <button disabled={busy} data-testid="upload-submit">{busy ? "Working…" : real ? (card ? `Send invitations to ${totalGuests} guests` : "Check the file") : "Upload and start"}</button>
      </p>
    </form>
  );
}

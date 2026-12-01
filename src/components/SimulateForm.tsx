"use client";
import { useState } from "react";

const SAMPLES = ["will bring my wife", "I have a +1", "maybe, let me check", "can't make it", "please stop emailing me", "asdf"];

/** dry_run test aid (not part of the case): type or pick a reply and send it as if it arrived by email. */
export default function SimulateForm({ token, guests, action }: { token: string; guests: { pk: string; label: string }[]; action: (fd: FormData) => Promise<void> }) {
  const [text, setText] = useState("");
  return (
    <form action={action}>
      <input type="hidden" name="token" value={token} />
      <label htmlFor="sim-guest">Guest</label>
      <select id="sim-guest" name="guest">{guests.map((g) => <option key={g.pk} value={g.pk}>{g.label}</option>)}</select>
      <label htmlFor="sim-text">Their reply, in their own words</label>
      <textarea id="sim-text" name="text" rows={3} required value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a reply, or pick a sample below" />
      <p className="small mute" style={{ margin: "6px 0" }}>Samples:{" "}{SAMPLES.map((s) => <button key={s} type="button" className="sec" style={{ padding: "2px 9px", margin: "2px 4px 2px 0", fontWeight: 500, fontSize: 13 }} onClick={() => setText(s)}>{s}</button>)}</p>
      <button>Send reply</button>
    </form>
  );
}

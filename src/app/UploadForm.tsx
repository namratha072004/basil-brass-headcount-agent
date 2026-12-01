"use client";
import { useState } from "react";

export default function UploadForm({ live }: { live: boolean }) {
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ ok: boolean; errors: string[]; warnings: string[]; hostNotified?: boolean; path?: string } | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setRes(null);
    try {
      const r = await fetch("/api/events", { method: "POST", body: new FormData(e.currentTarget) });
      const j = await r.json();
      if (j.status === "started" && j.path) { window.location.href = j.path; return; }
      setRes({ ok: false, errors: j.problems ?? j.errors ?? ["Upload failed"], warnings: j.warnings ?? [], hostNotified: j.hostNotified });
    } catch (err: any) {
      setRes({ ok: false, errors: [`Could not reach the server: ${err.message}`], warnings: [] });
    } finally { setBusy(false); }
  }

  return (
    <form className="card" onSubmit={submit}>
      <label htmlFor="event-file">Excel file (.xlsx) with the sheets Guests and Event</label>
      <input id="event-file" data-testid="event-file" name="file" type="file" accept=".xlsx" required />
      <label style={{ fontWeight: 400 }}><input type="checkbox" name="demo" /> Demo mode: do NOT send real emails (emails are only shown in the Mailbox, replies are typed in)</label>
      {live && (
        <label style={{ fontWeight: 400 }}><input type="checkbox" name="confirm-live" required data-testid="confirm-live" /> I confirm: real emails will be sent to every guest in this file and to the host address. They cannot be recalled. (Tick &quot;Demo mode&quot; above to send nothing.)</label>
      )}
      <p><button disabled={busy} data-testid="upload-submit">{busy ? "Uploading…" : "Upload and start"}</button></p>
      {res && !res.ok && (
        <div className="banner bad" role="alert">
          <b>This file was NOT accepted. Nothing was sent to any guest.</b>
          <ul>{res.errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
          {res.hostNotified && <small>The host was also told by email (see the Mailbox of the host address in dry_run: this event does not exist yet, so the message is in the audit log).</small>}
        </div>
      )}
      {res && res.warnings.length > 0 && <div className="banner warn"><b>Warnings</b><ul>{res.warnings.map((e, i) => <li key={i}>{e}</li>)}</ul></div>}
    </form>
  );
}

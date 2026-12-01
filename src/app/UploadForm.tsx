"use client";
import { useState } from "react";

export default function UploadForm() {
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ ok: boolean; errors: string[]; warnings: string[]; hostNotified?: boolean; path?: string } | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setRes(null);
    try {
      const r = await fetch("/api/upload", { method: "POST", body: new FormData(e.currentTarget) });
      const j = await r.json();
      if (j.ok && j.path) { window.location.href = j.path; return; }
      setRes({ ok: false, errors: j.errors ?? [j.error ?? "Upload failed"], warnings: j.warnings ?? [], hostNotified: j.hostNotified });
    } catch (err: any) {
      setRes({ ok: false, errors: [`Could not reach the server: ${err.message}`], warnings: [] });
    } finally { setBusy(false); }
  }

  return (
    <form className="card" onSubmit={submit}>
      <label htmlFor="file">Excel file (.xlsx)</label>
      <input id="file" name="file" type="file" accept=".xlsx" required />
      <label style={{ fontWeight: 400 }}><input type="checkbox" name="replace" /> Replace the running event with the same event ID (stops its timers; nothing is emailed about it)</label>
      <label style={{ fontWeight: 400 }}><input type="checkbox" name="demo" /> Demo mode: do NOT send real emails (emails are only shown in the Mailbox, replies are typed in)</label>
      <p><button disabled={busy}>{busy ? "Uploading…" : "Upload and start"}</button></p>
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

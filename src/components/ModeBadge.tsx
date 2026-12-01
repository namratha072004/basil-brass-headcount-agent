/** Persistent DRY RUN / LIVE badge. In dry run, the title says plainly that nothing is sent. */
export default function ModeBadge({ mode }: { mode: "dry_run" | "live" }) {
  return mode === "live"
    ? <span className="badge live" title="Real emails are being sent from the agency Gmail">Live</span>
    : <span className="badge dry" title="Dry run: emails are written to the Mailbox, none are sent">Dry run</span>;
}

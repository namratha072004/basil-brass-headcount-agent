"use client";
import { usePathname } from "next/navigation";

/** DEMO/LIVE badge on every screen. On event pages the event's own badge is shown instead, so the two never disagree. */
export default function HeaderMode({ mode }: { mode: "dry_run" | "live" }) {
  const path = usePathname() ?? "";
  if (path.startsWith("/e/")) return null;
  return mode === "live"
    ? <span className="badge live" title="This server sends real email from the agency Gmail to ALLOWED_RECIPIENTS. Tick Demo mode on the upload page to send nothing.">Live</span>
    : <span className="badge dry" title="Demo only: this server cannot send real email.">Demo</span>;
}

"use client";
import { usePathname } from "next/navigation";

/** DEMO/LIVE badge on every screen. On event pages the event's own badge is shown instead, so the two never disagree. */
export default function HeaderMode({ liveAvailable }: { liveAvailable: boolean }) {
  const path = usePathname() ?? "";
  if (path.startsWith("/e/")) return null;
  return <span className="badge dry" title={liveAvailable ? "Demo is the default. Real email needs an explicit switch and a confirmation." : "Demo only: this server cannot send real email."}>Demo by default</span>;
}

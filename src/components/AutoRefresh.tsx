"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

/** Live updates: refreshes the page every 5 s and, while the window is open, asks for a tick every 20 s (idempotent). Shows "Updated Ns ago". */
export default function AutoRefresh({ token, active }: { token: string; active: boolean }) {
  const router = useRouter();
  const [sec, setSec] = useState(0);
  useEffect(() => {
    let last = Date.now(), tickAt = 0;
    const id = setInterval(async () => {
      setSec(Math.round((Date.now() - last) / 1000));
    }, 1000);
    const poll = setInterval(async () => {
      if (active && Date.now() - tickAt > 20000) { tickAt = Date.now(); await fetch(`/api/e/${token}/tick`, { method: "POST" }).catch(() => {}); }
      router.refresh(); last = Date.now(); setSec(0);
    }, 5000);
    return () => { clearInterval(id); clearInterval(poll); };
  }, [token, active, router]);
  return <span className="small mute" aria-live="off">Updated {sec}s ago</span>;
}

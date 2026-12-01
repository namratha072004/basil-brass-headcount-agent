"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

/**
 * Live updates. Refreshes the page every 8 s and, while the window is open, asks for a tick every 20 s (idempotent). Shows "Updated Ns ago".
 * It never refreshes while the host is pressing something, typing, or the tab is hidden: a refresh in the middle of a click is what made
 * buttons need two clicks.
 */
export default function AutoRefresh({ token, active }: { token: string; active: boolean }) {
  const router = useRouter();
  const [sec, setSec] = useState(0);
  const lastTouch = useRef(0);
  useEffect(() => {
    let last = Date.now(), tickAt = 0, busy = false;
    const touch = () => { lastTouch.current = Date.now(); };
    for (const ev of ["pointerdown", "keydown", "focusin", "touchstart"]) window.addEventListener(ev, touch, true);
    const id = setInterval(() => setSec(Math.round((Date.now() - last) / 1000)), 1000);
    const poll = setInterval(async () => {
      if (busy || document.hidden) return;
      const el = document.activeElement as HTMLElement | null;
      const typing = !!el && ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
      if (typing || Date.now() - lastTouch.current < 4000) return; // the host is in the middle of something
      busy = true;
      try {
        if (active && Date.now() - tickAt > 20000) { tickAt = Date.now(); await fetch(`/api/e/${token}/tick`, { method: "POST" }).catch(() => {}); }
        router.refresh(); last = Date.now(); setSec(0);
      } finally { busy = false; }
    }, 8000);
    return () => { clearInterval(id); clearInterval(poll); for (const ev of ["pointerdown", "keydown", "focusin", "touchstart"]) window.removeEventListener(ev, touch, true); };
  }, [token, active, router]);
  return <span className="small mute" aria-live="off">Updated {sec}s ago</span>;
}

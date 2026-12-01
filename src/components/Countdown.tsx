"use client";
import { useEffect, useState } from "react";

const fmt = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60; return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`; };

/** Live countdown to the window close. Starts from the server's "now" (which can be a virtual clock in demo), so it never disagrees with the board. */
export default function Countdown({ closesAt, effNow }: { closesAt: string; effNow: string }) {
  const [left, setLeft] = useState<number>(new Date(closesAt).getTime() - new Date(effNow).getTime());
  useEffect(() => {
    const base = new Date(closesAt).getTime() - new Date(effNow).getTime(); const t0 = Date.now(); setLeft(base);
    const id = setInterval(() => setLeft(base - (Date.now() - t0)), 1000); return () => clearInterval(id);
  }, [closesAt, effNow]);
  return <span role="timer" aria-live="off" className="countdown num" data-testid="countdown">{left <= 0 ? "closing now" : fmt(left)}</span>;
}

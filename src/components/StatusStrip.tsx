"use client";
import { useEffect, useState } from "react";

type Lvl = "ok" | "warn" | "bad";
/** Small live status on every screen: Database, Email, Reply AI. Links to the full health page. */
export default function StatusStrip() {
  const [h, setH] = useState<any>(null);
  useEffect(() => {
    let alive = true;
    const load = () => fetch("/api/health", { cache: "no-store" }).then((r) => r.json()).then((j) => alive && setH(j)).catch(() => alive && setH({ status: "bad", database: { level: "bad" }, email: { level: "warn", mode: "?" }, reader: { level: "warn", provider: "?" } }));
    load(); const id = setInterval(load, 30000); return () => { alive = false; clearInterval(id); };
  }, []);
  const dot = (l: Lvl | undefined) => <span aria-hidden="true" className={`dot ${l ?? "none"}`} />;
  if (!h) return <a href="/health" className="strip" aria-label="System status loading">System…</a>;
  return (
    <a href="/health" className="strip" aria-label={`System status: database ${h.database?.level}, email ${h.email?.level}, reply AI ${h.reader?.level}. Open the health page`}>
      <span>{dot(h.database?.level)}Database</span><span>{dot(h.email?.level)}Email {h.email?.mode === "live" ? "Live" : "Demo"}</span><span>{dot(h.reader?.level)}Reply AI</span>
    </a>
  );
}

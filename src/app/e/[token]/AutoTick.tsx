"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Safety net (ADR 0003): while the page is open, ask for a tick every 20 s and refresh. Idempotent. */
export default function AutoTick({ token, active }: { token: string; active: boolean }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(async () => {
      if (active) await fetch(`/api/e/${token}/tick`, { method: "POST" }).catch(() => {});
      router.refresh();
    }, 20000);
    return () => clearInterval(id);
  }, [token, active, router]);
  return null;
}

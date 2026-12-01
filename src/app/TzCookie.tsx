"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Remembers the host's time zone in a cookie so the server can show times in the host's local time. */
export default function TzCookie() {
  const router = useRouter();
  useEffect(() => {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (tz && !document.cookie.split("; ").includes(`tz=${tz}`)) { document.cookie = `tz=${tz}; path=/; max-age=31536000; samesite=lax`; router.refresh(); }
    } catch { /* keep UTC */ }
  }, [router]);
  return null;
}

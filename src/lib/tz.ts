import { cookies } from "next/headers";

/** The host's own time zone (the browser sets the "tz" cookie once). UTC until it is known. */
export async function hostTz(): Promise<string> {
  const c = (await cookies()).get("tz")?.value;
  if (c) { try { new Intl.DateTimeFormat("en-GB", { timeZone: c }); return c; } catch { /* fall through */ } }
  return "UTC";
}
/** 24-hour date and time in the given zone. */
export const fmtDT = (d: Date | string, tz: string) => new Date(d).toLocaleString("en-GB", { timeZone: tz, hour12: false, day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" });
/** 24-hour time only (HH:MM:SS) in the given zone. */
export const fmtT = (d: Date | string, tz: string) => new Date(d).toLocaleTimeString("en-GB", { timeZone: tz, hour12: false });

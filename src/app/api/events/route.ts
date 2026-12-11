import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { emailMode, getAdapter } from "@/lib/email";
import { handleUpload } from "@/lib/engine/upload";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const MAX_BYTES = 5_000_000;

/**
 * POST /api/events  (multipart/form-data, the Excel file in the field "file"). The upload IS the trigger (D10).
 * The server's mode decides (EMAIL_MODE; live in production). demo=on sends nothing. In live mode only ALLOWED_RECIPIENTS may receive mail; others are BLOCKED and alerted.
 * 200: { event_id, event_url, status: "started", problems: [], warnings: [], duplicate_of: [], events: [...] }  (a repeated event_id is accepted as a separate event and flagged in warnings + duplicate_of)  (a file may hold several events; event_id/event_url are the first, `events` lists all)
 * 422: { event_id, event_url: null, status: "rejected", problems: [every problem], ... }  and NOTHING was sent to any guest.
 */
export async function POST(req: Request) {
  const reject = (problems: string[], code: number, extra: Record<string, unknown> = {}) =>
    NextResponse.json({ event_id: null, event_url: null, status: "rejected", problems, warnings: [], ok: false, errors: problems, ...extra }, { status: code });
  try {
    let form: FormData;
    try { form = await req.formData(); } // a JSON body, an empty body or a broken multipart request is the caller's mistake, not a server error
    catch { return reject(["The request must be multipart/form-data with the Excel file in the field named \"file\" (for example: curl -F file=@guests.xlsx -F demo=on <url>/api/events)."], 415); }
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) return reject(["No file was uploaded. Send the Excel file in the multipart field named \"file\"."], 400);
    if (file.size > MAX_BYTES) return reject(["The file is larger than 5 MB."], 400);
    // Owner decision: the server's mode decides (live in production), because an automated tester cannot tick "Demo mode".
    // Demo only when asked (demo=on). In live mode the allowlist (ALLOWED_RECIPIENTS) is the safety net: other addresses are BLOCKED and alerted.
    const buf = Buffer.from(await file.arrayBuffer());
    const mode: "dry_run" | "live" = form.get("demo") === "on" ? "dry_run" : emailMode();
    if (mode === "live") await getAdapter("live"); // fail loudly now if the Gmail keys are missing
    const sql = await getDb();
    const r = await handleUpload(sql, buf, { now: new Date(), emailMode: mode, live: () => getAdapter("live") });
    if (!r.ok) {
      // Only events uploaded from THIS browser can be cancelled from here (their link is already this browser's own).
      let own: string[] = []; try { own = JSON.parse((await cookies()).get("my_events")?.value ?? "[]"); } catch { own = []; }
      const cancellable = (r.duplicates ?? []).filter((d) => own.includes(d.token) && ["running", "closed"].includes(d.status)).map((d) => ({ event_id: d.eventId, token: d.token, name: d.name, status: d.status }));
      return reject(r.errors, 422, { warnings: r.warnings, hostNotified: r.hostNotified, event_id: r.eventId ?? null, cancellable });
    }
    // remember THIS browser's events (so the home page can list only the host's own events, never other people's links)
    const jar = await cookies();
    let mine: string[] = []; try { mine = JSON.parse(jar.get("my_events")?.value ?? "[]"); } catch { mine = []; }
    const toks = (r.events ?? []).map((e) => new URL(e.dashboardUrl).pathname.split("/").pop()!);
    const res = NextResponse.json({
      event_id: r.eventId, event_url: r.dashboardUrl, status: "started", problems: [], warnings: r.warnings, mode,
      ok: true, errors: [], hostNotified: false, duplicate_of: (r.duplicates ?? []).map((d) => ({ event_id: d.eventId, name: d.name, status: d.status })), events: (r.events ?? []).map((e) => ({ event_id: e.eventId, event_url: e.dashboardUrl, path: new URL(e.dashboardUrl).pathname })), eventPk: r.eventPk, dashboardUrl: r.dashboardUrl, path: new URL(r.dashboardUrl!).pathname,
    });
    res.cookies.set("my_events", JSON.stringify([...toks, ...mine.filter((x) => !toks.includes(x))].slice(0, 40)), { path: "/", maxAge: 31536000, sameSite: "lax" });
    return res;
  } catch (e: any) {
    console.error("upload failed", e);
    return reject([`Server error: ${e.message}`], 500);
  }
}

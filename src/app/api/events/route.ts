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
 * Optional field "demo=on": run in dry_run (no real email) even when the server default is live.
 * 200: { event_id, event_url, status: "started", problems: [], warnings: [] }
 * 422: { event_id, event_url: null, status: "rejected", problems: [every problem], ... }  and NOTHING was sent to any guest.
 */
export async function POST(req: Request) {
  const reject = (problems: string[], code: number, extra: Record<string, unknown> = {}) =>
    NextResponse.json({ event_id: null, event_url: null, status: "rejected", problems, warnings: [], ok: false, errors: problems, ...extra }, { status: code });
  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) return reject(["No file was uploaded. Send the Excel file in the multipart field named \"file\"."], 400);
    if (file.size > MAX_BYTES) return reject(["The file is larger than 5 MB."], 400);
    const mode: "dry_run" | "live" = form.get("demo") === "on" ? "dry_run" : emailMode();
    if (mode === "live") await getAdapter("live"); // fail loudly now if the Gmail keys are missing
    const sql = await getDb();
    const r = await handleUpload(sql, Buffer.from(await file.arrayBuffer()), { now: new Date(), emailMode: mode, live: () => getAdapter("live") });
    if (!r.ok) return reject(r.errors, 422, { warnings: r.warnings, hostNotified: r.hostNotified, event_id: r.eventId ?? null });
    // remember THIS browser's events (so the home page can list only the host's own events, never other people's links)
    const jar = await cookies();
    let mine: string[] = []; try { mine = JSON.parse(jar.get("my_events")?.value ?? "[]"); } catch { mine = []; }
    const tok = new URL(r.dashboardUrl!).pathname.split("/").pop()!;
    const res = NextResponse.json({
      event_id: r.eventId, event_url: r.dashboardUrl, status: "started", problems: [], warnings: r.warnings, mode,
      ok: true, errors: [], hostNotified: false, eventPk: r.eventPk, dashboardUrl: r.dashboardUrl, path: new URL(r.dashboardUrl!).pathname,
    });
    res.cookies.set("my_events", JSON.stringify([tok, ...mine.filter((x) => x !== tok)].slice(0, 12)), { path: "/", maxAge: 31536000, sameSite: "lax" });
    return res;
  } catch (e: any) {
    console.error("upload failed", e);
    return reject([`Server error: ${e.message}`], 500);
  }
}

import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { emailMode, getAdapter } from "@/lib/email";
import { handleUpload } from "@/lib/engine/upload";
import { liveConfirmed, liveSummary } from "@/lib/engine/liveGuard";
import { BLOCK_REASON_EMPTY } from "@/lib/email/allowlist";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const MAX_BYTES = 5_000_000;

/**
 * POST /api/events  (multipart/form-data, the Excel file in the field "file"). The upload IS the trigger (D10).
 * DEMO is the default: no real email. Live needs live=on AND confirm_live=<number of emails> (409 tells the number and the first three addresses).
 * 200: { event_id, event_url, status: "started", problems: [], warnings: [], events: [...] }  (a file may hold several events; event_id/event_url are the first, `events` lists all)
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
    // P0.1: DEMO is the default. Real email only when the caller asks for it (live=on), the server allows it, and the exact email count is confirmed.
    const buf = Buffer.from(await file.arrayBuffer());
    let mode: "dry_run" | "live" = "dry_run";
    if (form.get("live") === "on" && form.get("demo") !== "on") {
      if (emailMode() !== "live") return reject(["Live email is switched off on this server (EMAIL_MODE is dry_run). Nothing was started. Upload again without live=on to run in demo mode."], 403);
      const sum = liveSummary(buf);
      if (sum?.allowlistEmpty) return reject([BLOCK_REASON_EMPTY + " Nothing was started. Upload in demo mode, or set ALLOWED_RECIPIENTS."], 403, { status: "live_blocked" });
      if (sum && !liveConfirmed(sum, form.get("confirm_live")))
        return reject([`Live mode would send ${sum.emailCount} real email${sum.emailCount === 1 ? "" : "s"} (first: ${sum.firstAddresses.join(", ")})${sum.blockedCount ? `; ${sum.blockedCount} of them are not on ALLOWED_RECIPIENTS and would be blocked` : ""}. Nothing was sent. To go ahead, send confirm_live=${sum.emailCount}.`], 409, { status: "confirmation_required", emails: sum.emailCount, first_addresses: sum.firstAddresses });
      mode = "live";
      await getAdapter("live"); // fail loudly now if the Gmail keys are missing
    }
    const sql = await getDb();
    const r = await handleUpload(sql, buf, { now: new Date(), emailMode: mode, live: () => getAdapter("live") });
    if (!r.ok) return reject(r.errors, 422, { warnings: r.warnings, hostNotified: r.hostNotified, event_id: r.eventId ?? null });
    // remember THIS browser's events (so the home page can list only the host's own events, never other people's links)
    const jar = await cookies();
    let mine: string[] = []; try { mine = JSON.parse(jar.get("my_events")?.value ?? "[]"); } catch { mine = []; }
    const toks = (r.events ?? []).map((e) => new URL(e.dashboardUrl).pathname.split("/").pop()!);
    const res = NextResponse.json({
      event_id: r.eventId, event_url: r.dashboardUrl, status: "started", problems: [], warnings: r.warnings, mode,
      ok: true, errors: [], hostNotified: false, events: (r.events ?? []).map((e) => ({ event_id: e.eventId, event_url: e.dashboardUrl, path: new URL(e.dashboardUrl).pathname })), eventPk: r.eventPk, dashboardUrl: r.dashboardUrl, path: new URL(r.dashboardUrl!).pathname,
    });
    res.cookies.set("my_events", JSON.stringify([...toks, ...mine.filter((x) => !toks.includes(x))].slice(0, 40)), { path: "/", maxAge: 31536000, sameSite: "lax" });
    return res;
  } catch (e: any) {
    console.error("upload failed", e);
    return reject([`Server error: ${e.message}`], 500);
  }
}

import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { emailMode, getAdapter } from "@/lib/email";
import { handleUpload } from "@/lib/engine/upload";

export const dynamic = "force-dynamic";
const MAX_BYTES = 2_000_000;

export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) return NextResponse.json({ ok: false, errors: ["No file was uploaded."], warnings: [] }, { status: 400 });
    if (file.size > MAX_BYTES) return NextResponse.json({ ok: false, errors: ["The file is larger than 2 MB."], warnings: [] }, { status: 400 });
    // Default for everyone: dry_run (demo, nothing leaves the system). LIVE (real Gmail) only with the owner's secret code,
    // otherwise any stranger on this public site could make the owner's Gmail send mail to arbitrary addresses.
    let mode: "dry_run" | "live" = emailMode();
    // ANY live upload needs the owner code: the form switch, or EMAIL_MODE=live set in the environment (so a live default can never be open to strangers).
    if (form.get("live") === "on" || mode === "live") {
      const code = process.env.LIVE_UPLOAD_CODE ?? "";
      const given = String(form.get("livecode") ?? "");
      const same = code.length >= 8 && given.length === code.length && timingSafeEqual(Buffer.from(given), Buffer.from(code));
      if (!same) return NextResponse.json({ ok: false, errors: ["Live mode needs the correct live code. Nothing was uploaded or sent. Untick \"Send real emails\" to run the demo (dry_run). (If EMAIL_MODE=live is set in the environment, the code is always required.)"], warnings: [] }, { status: 403 });
      mode = "live";
    }
    if (mode === "live") await getAdapter("live"); // fail loudly now if the Gmail keys are missing
    const sql = await getDb();
    const r = await handleUpload(sql, Buffer.from(await file.arrayBuffer()), { now: new Date(), emailMode: mode, replaceRunning: form.get("replace") === "on", live: () => getAdapter("live") });
    return NextResponse.json({ ...r, path: r.dashboardUrl ? new URL(r.dashboardUrl).pathname : undefined }, { status: r.ok ? 200 : 422 });
  } catch (e: any) {
    console.error("upload failed", e);
    return NextResponse.json({ ok: false, errors: [`Server error: ${e.message}`], warnings: [] }, { status: 500 });
  }
}

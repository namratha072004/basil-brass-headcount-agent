import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { emailMode, getAdapter } from "@/lib/email";
import { handleUpload } from "@/lib/engine/upload";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const MAX_BYTES = 2_000_000;

export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) return NextResponse.json({ ok: false, errors: ["No file was uploaded."], warnings: [] }, { status: 400 });
    if (file.size > MAX_BYTES) return NextResponse.json({ ok: false, errors: ["The file is larger than 2 MB."], warnings: [] }, { status: 400 });
    // Default = the environment's mode (live in production: real Gmail). A tick box lets anyone run the demo instead (dry_run: nothing is sent).
    const mode: "dry_run" | "live" = form.get("demo") === "on" ? "dry_run" : emailMode();
    if (mode === "live") await getAdapter("live"); // fail loudly now if the Gmail keys are missing
    const sql = await getDb();
    const r = await handleUpload(sql, Buffer.from(await file.arrayBuffer()), { now: new Date(), emailMode: mode, replaceRunning: form.get("replace") === "on", live: () => getAdapter("live") });
    return NextResponse.json({ ...r, path: r.dashboardUrl ? new URL(r.dashboardUrl).pathname : undefined }, { status: r.ok ? 200 : 422 });
  } catch (e: any) {
    console.error("upload failed", e);
    return NextResponse.json({ ok: false, errors: [`Server error: ${e.message}`], warnings: [] }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { eventByToken, stopEvent } from "@/lib/engine/host";

export const dynamic = "force-dynamic";

/** Cancel an event that is still running or waiting for approval, so its event ID is free again. Body: { token }. Nothing is emailed. An approved event cannot be cancelled (the caterer was already told). */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const token = typeof body?.token === "string" ? body.token : "";
  const sql = await getDb();
  const ev: any = token ? await eventByToken(sql, token) : null;
  if (!ev) return NextResponse.json({ ok: false, message: "Unknown event." }, { status: 404 });
  if (!["running", "closed"].includes(ev.status)) return NextResponse.json({ ok: false, message: `This event is ${ev.status} and cannot be cancelled.` }, { status: 409 });
  await stopEvent(sql, ev.id);
  return NextResponse.json({ ok: true, message: `Event ${ev.event_id} cancelled. No emails were sent about it.` });
}

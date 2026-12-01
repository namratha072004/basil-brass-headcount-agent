import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getAdapter } from "@/lib/email";
import { tick } from "@/lib/engine/tick";
import { getReader } from "@/lib/reader";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** The per-minute clock (Supabase pg_cron + pg_net, docs/decisions/0003). Idempotent: safe to call twice. */
export async function POST(req: Request) {
  const secret = process.env.TICK_SECRET;
  if (!secret) return NextResponse.json({ ok: false, error: "TICK_SECRET is not set" }, { status: 500 }); // fail loudly
  if (req.headers.get("x-tick-secret") !== secret) return NextResponse.json({ ok: false, error: "unauthorised" }, { status: 401 });
  const sql = await getDb();
  const s = await tick({ sql, reader: getReader(sql), now: new Date(), live: () => getAdapter("live") });
  return NextResponse.json({ ok: true, ...s });
}

import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getAdapter } from "@/lib/email";
import { eventByToken } from "@/lib/engine/host";
import { tick } from "@/lib/engine/tick";
import { getReader } from "@/lib/reader";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Safety net (ADR 0003): the open event page asks for a tick. Needs the unguessable dashboard token; idempotent. */
export async function POST(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const sql = await getDb();
  if (!(await eventByToken(sql, token))) return NextResponse.json({ ok: false }, { status: 404 });
  return NextResponse.json({ ok: true, ...(await tick({ sql, reader: getReader(sql), now: new Date(), live: () => getAdapter("live") })) });
}

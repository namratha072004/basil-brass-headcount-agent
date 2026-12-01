import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { loadHealth } from "@/lib/engine/health";

export const dynamic = "force-dynamic";
/** Machine-readable system health. No secrets, no addresses, no names. */
export async function GET() {
  let sql = null; try { sql = await getDb(); } catch { /* reported as database down */ }
  return NextResponse.json(await loadHealth(sql), { headers: { "cache-control": "no-store" } });
}

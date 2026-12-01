import { getDb } from "@/lib/db";
import { eventByToken } from "@/lib/engine/host";
import { loadDashboard } from "@/lib/engine/dashboard";
import { decisionLabel, reasonFor } from "@/lib/logic/reason";

export const dynamic = "force-dynamic";
const q = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const DIET: Record<string, string> = { veg: "Veg", non_veg: "Non-veg", jain: "Jain", not_stated: "Not stated" };

/** Per-guest report as CSV. No email addresses. */
export async function GET(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params; const sql = await getDb(); const ev = await eventByToken(sql, token);
  if (!ev) return new Response("Not found", { status: 404 });
  const d = await loadDashboard(sql, ev, new Date()); const closed = ev.status !== "running";
  const head = ["guest_id", "name", "vip", "decision", "seats", "diets", "reason"];
  const lines = d.rows.map((g: any) => [g.guest_id, g.name, g.vip ? "Yes" : "No", decisionLabel(g), g.seats_given, (g.people ?? []).slice(0, g.seats_given).map((p: any) => DIET[p.diet] + (p.allergy ? ` (${p.allergy})` : "")).join("; "), reasonFor(g, closed)].map(q).join(","));
  return new Response([head.join(","), ...lines].join("\n") + "\n", { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${ev.event_id}-report.csv"`, "cache-control": "no-store" } });
}

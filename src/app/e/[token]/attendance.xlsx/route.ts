import { getDb } from "@/lib/db";
import { eventByToken } from "@/lib/engine/host";
import { loadDashboard } from "@/lib/engine/dashboard";
import { buildAttendanceWorkbook } from "@/lib/logic/attendanceFile";

export const dynamic = "force-dynamic";
/** Attendance list as .xlsx (no email addresses). */
export async function GET(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params; const sql = await getDb(); const ev = await eventByToken(sql, token);
  if (!ev) return new Response("Not found", { status: 404 });
  const d = await loadDashboard(sql, ev, new Date());
  const buf = buildAttendanceWorkbook({ eventId: ev.event_id, eventName: ev.event_name, closed: ev.status !== "running", capacity: ev.venue_capacity, total: d.tally.total, diets: d.tally.diets, allergies: d.tally.allergies, guests: d.rows as any });
  return new Response(new Uint8Array(buf), { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="attendance_${ev.event_id}.xlsx"`, "cache-control": "no-store" } });
}

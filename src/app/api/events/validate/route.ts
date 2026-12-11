import { NextResponse } from "next/server";
import { VIP_SEATS_RESERVED } from "@/lib/config";
import { parseWorkbook, validateIntake } from "@/lib/intake/validate";
import { liveSummary } from "@/lib/engine/liveGuard";

export const dynamic = "force-dynamic";

/** Validate only: tells the host what the file contains (or exactly what is wrong) BEFORE anything starts. Sends nothing, stores nothing. */
export async function POST(req: Request) {
  let form: FormData;
  try { form = await req.formData(); } catch { return NextResponse.json({ valid: false, problems: ["The request must be multipart/form-data with the Excel file in the field named \"file\"."], warnings: [] }, { status: 415 }); }
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ valid: false, problems: ["No file was uploaded."], warnings: [] }, { status: 400 });
  const buf = Buffer.from(await file.arrayBuffer()); const r = validateIntake(parseWorkbook(buf));
  if (!r.ok || !r.plans) return NextResponse.json({ valid: false, problems: r.errors, warnings: r.warnings }, { status: 422 });
  const summaries = r.plans.map(({ event: e, guests }) => { const vips = guests.filter((g) => g.vip).length; const reserved = Math.min(e.venueCapacity, vips * VIP_SEATS_RESERVED);
    return { eventName: e.eventName, eventId: e.eventId, capacity: e.venueCapacity, hostEmail: e.hostEmail, catererEmail: e.catererEmail, gap: e.reminderGapMinutes, window: e.rsvpWindowMinutes, guests: guests.length, vips, reservedSeats: reserved, openSeats: e.venueCapacity - reserved }; });
  return NextResponse.json({ valid: true, problems: [], warnings: r.warnings, summary: summaries[0], summaries, live: liveSummary(buf) });
}

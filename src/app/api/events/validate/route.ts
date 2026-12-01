import { NextResponse } from "next/server";
import { VIP_SEATS_RESERVED } from "@/lib/config";
import { parseWorkbook, validateIntake } from "@/lib/intake/validate";

export const dynamic = "force-dynamic";

/** Validate only: tells the host what the file contains (or exactly what is wrong) BEFORE anything starts. Sends nothing, stores nothing. */
export async function POST(req: Request) {
  const form = await req.formData(); const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ valid: false, problems: ["No file was uploaded."], warnings: [] }, { status: 400 });
  const r = validateIntake(parseWorkbook(Buffer.from(await file.arrayBuffer())));
  if (!r.ok || !r.event || !r.guests) return NextResponse.json({ valid: false, problems: r.errors, warnings: r.warnings }, { status: 422 });
  const vips = r.guests.filter((g) => g.vip).length; const reserved = Math.min(r.event.venueCapacity, vips * VIP_SEATS_RESERVED);
  return NextResponse.json({
    valid: true, problems: [], warnings: r.warnings,
    summary: { eventName: r.event.eventName, eventId: r.event.eventId, capacity: r.event.venueCapacity, hostEmail: r.event.hostEmail, catererEmail: r.event.catererEmail, gap: r.event.reminderGapMinutes, window: r.event.rsvpWindowMinutes, guests: r.guests.length, vips, reservedSeats: reserved, openSeats: r.event.venueCapacity - reserved },
  });
}

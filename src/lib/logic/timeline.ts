// Timeline marks for an event, computed ONLY from the event's own start, gap and window (never from fixed numbers).
import { MAX_REMINDERS } from "../config";

export interface Mark { key: "invite" | "reminder1" | "reminder2" | "close"; label: string; minutes: number; at: Date; pct: number }

export function timelineMarks(startedAt: Date, gapMin: number, windowMin: number): Mark[] {
  const at = (m: number) => new Date(startedAt.getTime() + m * 60_000);
  const marks: Mark[] = [{ key: "invite", label: "Invite", minutes: 0, at: at(0), pct: 0 }];
  for (let n = 1; n <= MAX_REMINDERS; n++) {
    const m = n * gapMin;
    if (m < windowMin) marks.push({ key: n === 1 ? "reminder1" : "reminder2", label: `Reminder ${n}`, minutes: m, at: at(m), pct: (m / windowMin) * 100 }); // O11: only before close
  }
  marks.push({ key: "close", label: "Window closes", minutes: windowMin, at: at(windowMin), pct: 100 });
  return marks;
}

/** Position (0 to 100) of "now" on the track, clamped. */
export const nowPct = (startedAt: Date, windowMin: number, now: Date) => Math.max(0, Math.min(100, ((now.getTime() - startedAt.getTime()) / 60_000 / windowMin) * 100));

/** The next mark after now (null once the window has closed). */
export const nextMark = (marks: Mark[], now: Date) => marks.find((m) => m.at.getTime() > now.getTime()) ?? null;

export function countdown(to: Date, now: Date): string {
  const s = Math.max(0, Math.round((to.getTime() - now.getTime()) / 1000));
  const m = Math.floor(s / 60), r = s % 60;
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min ${String(r).padStart(2, "0")} s`;
}

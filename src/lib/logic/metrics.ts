// Board numbers. Counting only: seating itself is decided by the seat allocator, never here.
import { VIP_SEATS_RESERVED } from "../config";

export interface MetricGuest { vip: boolean; reply_status: string; seat_status: string; seats_given: number }

export function boardMetrics(guests: MetricGuest[], capacity: number) {
  const vips = guests.filter((g) => g.vip).length;
  const reserved = Math.min(capacity, vips * VIP_SEATS_RESERVED);
  const confirmed = guests.reduce((n, g) => n + g.seats_given, 0);
  const vipSeats = guests.filter((g) => g.vip).reduce((n, g) => n + g.seats_given, 0);
  const otherSeats = confirmed - vipSeats;
  const open = Math.max(0, capacity - reserved - otherSeats); // seats still open to non-VIPs
  const by = (f: (g: MetricGuest) => boolean) => guests.filter(f).length;
  return {
    capacity, reserved, confirmed, otherSeats, vipSeats, open, waitlisted: by((g) => g.seat_status === "WAITLISTED"),
    funnel: {
      invited: guests.length,
      replied: by((g) => g.reply_status !== "no_reply"),
      coming: by((g) => g.reply_status === "coming" && g.seat_status !== "WAITLISTED"),
      declined: by((g) => g.reply_status === "declined"),
      onHold: by((g) => g.reply_status === "unclear"),
      noReply: by((g) => g.reply_status === "no_reply"),
      optedOut: by((g) => g.reply_status === "opted_out"),
      waitlisted: by((g) => g.seat_status === "WAITLISTED"),
    },
    seg: { vip: reserved, other: Math.min(otherSeats, Math.max(0, capacity - reserved)), open },
  };
}

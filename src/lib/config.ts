// All tunable constants in ONE place. Open decisions (O1..O17) are marked "DECISION PENDING O<n>":
// each is a one-line change here. See docs/PROJECT_CONTEXT.md.

export const VIP_SEATS_RESERVED = 2; // D1: the VIP and one plus-one
export const MAX_REMINDERS = 2; // case rule 3
export const MAX_CLARIFY = 1; // case rule 5
export const WINDOW_WARN_MINUTES = 120; // O13: warn only above this (owner expects a result within two hours)
export const GUEST_CEILING = 120;
// Live (real email) events: default = the case's ceiling (120). Owner can lower it with env LIVE_MAX_GUESTS (a safety limit for the owner's own Gmail).
export const LIVE_MAX_GUESTS = Number(process.env.LIVE_MAX_GUESTS || 120); // capability ceiling: warn above this
export const RETRY_CAPS = { llm: 3, emailSend: 3 } as const;
export const TICK_LIMITS = { sendsPerTick: 50, repliesPerTick: 25 } as const;
export const MAX_REPLY_CHARS_TO_LLM = 2000;

// DECISION PENDING O8: labels for final status. Unclear after one clarification shows NO_REPLY; opted-out shows DECLINED.
export const REPLY_STATUS_TO_LABEL = {
  coming: "ATTENDING", // refined by the seat allocator (may become WAITLISTED)
  declined: "DECLINED",
  opted_out: "DECLINED",
  unclear: "NO_REPLY",
  no_reply: "NO_REPLY",
} as const;

// DECISION PENDING O3: escalation goes out at window close. The send point is ONE function: engine/close.ts sendEscalations().
export const ESCALATE_AT: "window_close" = "window_close";

// DECISION PENDING O1: approval without a login.
export const APPROVAL = {
  requireEscalationAck: true, // explicit tick while a VIP escalation is open
  tokenBytes: 24,
  catererEmailFromSheetColumn: "caterer_email", // optional column in the Event sheet
} as const;

// DECISION PENDING O6: changed answers are never auto-resolved; the host decides.
export const AUTO_RESOLVE_CHANGED_ANSWERS = false;

// DECISION PENDING O15: default email route. dry_run is the default; live stays disabled until keys exist.
export const DEFAULT_EMAIL_MODE: "dry_run" | "live" = "dry_run";

// Case-mandated values
export const SEAT_STATUSES = ["ATTENDING", "DECLINED", "WAITLISTED", "NO_REPLY"] as const;
export type SeatStatus = (typeof SEAT_STATUSES)[number];

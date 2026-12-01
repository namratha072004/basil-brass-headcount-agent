// All tunable constants in ONE place. Open decisions (O1..O17) are marked "DECISION PENDING O<n>":
// each is a one-line change here. See docs/PROJECT_CONTEXT.md.

export const VIP_SEATS_RESERVED = 2; // D1: the VIP and one plus-one
export const MAX_REMINDERS = 2; // case rule 3
export const MAX_CLARIFY = 1; // case rule 5
export const WINDOW_WARN_MINUTES = 120; // O13: warn only above this (owner expects a result within two hours)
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

/** P1.1 / A1: the case says one file is ONE event (the Event sheet has one row). Several Event rows are accepted only when ALLOW_MULTI_EVENT_FILE=true. */
export const allowMultiEventFile = () => (process.env.ALLOW_MULTI_EVENT_FILE ?? "").toLowerCase() === "true";

/** DECISION PENDING O18 (exploratory testing): more plus-ones than this in one reply is not plausible for a dinner; it goes to the host instead of being applied. */
export const MAX_PLAUSIBLE_PLUS_ONES = 10;

/** Owner decision (2026-12-01): an event ID is unique. Uploading a file whose event_id already exists (and is not stopped) is rejected. Only tests and the local demo server set this to true. */
export const allowDuplicateEventId = () => (process.env.ALLOW_DUPLICATE_EVENT_ID ?? "").toLowerCase() === "true";

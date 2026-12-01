// Design tokens for "Basil & Brass" (Prompt 2 O1). One file. CSS variables in globals.css mirror these values.
export const palette = {
  paper: "#F7F4EC", ink: "#1F2A24", "basil-700": "#2F5D46", "basil-100": "#E3EEE6",
  "brass-500": "#B08A3E", "brass-100": "#F3E9CF", line: "#DDD6C4",
  danger: "#A63D2F", warning: "#B7791F", "warning-text": "#8A5A12", info: "#2B6C8F", success: "#2F7D4F", white: "#FFFFFF", mute: "#5B655F",
} as const;

/** Every colour pairing the UI uses for TEXT, checked by scripts/check-contrast.ts (WCAG AA = 4.5:1). */
export const textPairs: { fg: keyof typeof palette; bg: keyof typeof palette; use: string }[] = [
  { fg: "ink", bg: "paper", use: "body text" },
  { fg: "ink", bg: "white", use: "text on cards" },
  { fg: "mute", bg: "paper", use: "secondary text" },
  { fg: "mute", bg: "white", use: "secondary text on cards" },
  { fg: "basil-700", bg: "paper", use: "links and headings" },
  { fg: "white", bg: "basil-700", use: "primary structure buttons, header" },
  { fg: "ink", bg: "brass-500", use: "primary action button (brass)" },
  { fg: "ink", bg: "brass-100", use: "brass tint chips" },
  { fg: "basil-700", bg: "basil-100", use: "basil tint chips" },
  { fg: "danger", bg: "white", use: "error text" },
  { fg: "danger", bg: "paper", use: "error text on paper" },
  { fg: "warning-text", bg: "white", use: "warning text (the orange #B7791F is for borders and icons only)" },
  { fg: "warning-text", bg: "paper", use: "warning text on paper" },
  { fg: "info", bg: "white", use: "info text" },
  { fg: "success", bg: "white", use: "success text" },
];

/** One status vocabulary (Prompt 2 O3). live = what the board shows; final = the case's four labels only. */
export type Tone = "success" | "danger" | "warning" | "info" | "neutral" | "brass";
export const GUEST_STATES = {
  INVITED: { label: "Invited", icon: "✉", tone: "neutral", final: "NO_REPLY" },
  REMINDER_1_SENT: { label: "Reminder 1 sent", icon: "⏰", tone: "info", final: "NO_REPLY" },
  REMINDER_2_SENT: { label: "Reminder 2 sent", icon: "⏰", tone: "info", final: "NO_REPLY" },
  COMING: { label: "Coming", icon: "✓", tone: "success", final: "ATTENDING" },
  DECLINED: { label: "Declined", icon: "✕", tone: "danger", final: "DECLINED" },
  ON_HOLD: { label: "On hold (maybe)", icon: "…", tone: "warning", final: "NO_REPLY" },
  UNCLEAR_NOT_ATTENDING: { label: "Unclear, not attending", icon: "?", tone: "warning", final: "NO_REPLY" },
  OPTED_OUT: { label: "Opted out", icon: "⊘", tone: "danger", final: "DECLINED" },
  WAITLISTED: { label: "Waitlisted", icon: "⏳", tone: "brass", final: "WAITLISTED" },
  PROMOTED: { label: "Moved up from waitlist", icon: "↑", tone: "success", final: "ATTENDING" },
  VIP_SILENT: { label: "VIP silent", icon: "!", tone: "danger", final: "NO_REPLY" },
  NO_REPLY: { label: "No reply", icon: "–", tone: "neutral", final: "NO_REPLY" },
} as const satisfies Record<string, { label: string; icon: string; tone: Tone; final: "ATTENDING" | "DECLINED" | "WAITLISTED" | "NO_REPLY" }>;
export type GuestState = keyof typeof GUEST_STATES;

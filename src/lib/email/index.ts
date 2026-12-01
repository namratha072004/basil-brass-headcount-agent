import { DEFAULT_EMAIL_MODE } from "../config";
import { dryRunAdapter, type EmailAdapter } from "./adapter";

export function emailMode(): "dry_run" | "live" {
  const m = (process.env.EMAIL_MODE || DEFAULT_EMAIL_MODE).toLowerCase();
  if (m !== "dry_run" && m !== "live") throw new Error(`EMAIL_MODE must be dry_run or live, got "${m}"`);
  return m;
}

/** Live adapter is created lazily so a missing key fails loudly only when live is actually requested. */
export async function getAdapter(mode: "dry_run" | "live"): Promise<EmailAdapter> {
  if (mode === "dry_run") return dryRunAdapter;
  const { createGmailAdapter } = await import("./gmail");
  return createGmailAdapter();
}

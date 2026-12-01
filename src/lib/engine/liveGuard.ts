// P0.1 / A3: real email needs an explicit switch AND a confirmation that states how many real emails go out and to whom.
import { parseWorkbook, validateIntake } from "../intake/validate";

export interface LiveSummary { emailCount: number; firstAddresses: string[] }

/** What would go out if this file were started now (guest invitations). null when the file is invalid (nothing would go out). */
export function liveSummary(file: Buffer | Uint8Array): LiveSummary | null {
  const r = validateIntake(parseWorkbook(file as Buffer));
  if (!r.ok || !r.plans) return null;
  const all = r.plans.flatMap((p) => p.guests.map((g) => g.email));
  return { emailCount: all.length, firstAddresses: all.slice(0, 3) };
}

/** The confirmation the caller must send back: the exact number of emails. Anything else is refused. */
export function liveConfirmed(sum: LiveSummary, provided: unknown): boolean {
  return String(provided ?? "").trim() === String(sum.emailCount);
}

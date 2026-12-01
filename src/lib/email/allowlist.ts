// Live-mode safety (sprint item 1): a real send goes only to an address on ALLOWED_RECIPIENTS (env, never in code or git).
// Entries are exact addresses, "@domain" for a whole domain, or "*" (the owner opening it on purpose for every address). An empty or missing list means NOTHING is sent in live mode.
export interface Allowlist { entries: string[]; empty: boolean }

export function allowlist(env: string | undefined = process.env.ALLOWED_RECIPIENTS): Allowlist {
  const entries = (env ?? "").split(/[,;\s]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);
  return { entries, empty: entries.length === 0 };
}

export function isAllowed(address: string, list: Allowlist = allowlist()): boolean {
  if (list.empty) return false;
  const a = address.trim().toLowerCase().replace(/^.*<([^>]+)>.*$/, "$1");
  return list.entries.some((e) => e === "*" || (e.startsWith("@") ? a.endsWith(e) : a === e));
}

export const BLOCK_REASON_EMPTY = "ALLOWED_RECIPIENTS is empty, so nothing is sent in live mode. Add the addresses you may email in Vercel.";
export const BLOCK_REASON = "This address is not on ALLOWED_RECIPIENTS, so it was not sent.";

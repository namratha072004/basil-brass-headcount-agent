// build_final_tally: pure code. One line per guest in the case's exact form, total incl. plus-ones, dietary counts.
import type { AllocGuest, Person, SeatResult } from "./types";

export interface Tally {
  lines: string[];
  total: number;
  diets: { veg: number; non_veg: number; jain: number; not_stated: number };
  allergies: { text: string; count: number }[];
  /** D4 flags, one per VIP with extra plus-ones */
  vipExtraFlags: { guestId: string; extra: number }[];
}

const normAllergy = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** People who actually hold a seat: the first `seatsGiven` of [guest, plus-one 1, ...]; unstated diets are "not_stated" (O10). */
export function seatedPeople(g: AllocGuest, r: SeatResult): Person[] {
  const out: Person[] = [];
  for (let i = 0; i < r.seatsGiven; i++) out.push(g.people[i] ?? { diet: "not_stated", allergy: null });
  return out;
}

export function buildTally(guests: AllocGuest[], results: SeatResult[]): Tally {
  const byId = new Map(results.map((r) => [r.guestId, r]));
  const lines: string[] = [];
  const diets = { veg: 0, non_veg: 0, jain: 0, not_stated: 0 };
  const allergyMap = new Map<string, number>();
  const vipExtraFlags: Tally["vipExtraFlags"] = [];
  let total = 0;
  for (const g of guests) {
    const r = byId.get(g.guestId)!;
    lines.push(`${g.guestId} | ${r.seatStatus} | ${r.seatsGiven}`);
    total += r.seatsGiven;
    for (const p of seatedPeople(g, r)) {
      diets[p.diet]++;
      if (p.allergy) {
        const k = normAllergy(p.allergy);
        allergyMap.set(k, (allergyMap.get(k) ?? 0) + 1);
      }
    }
    if (r.vipExtraPlusOnes > 0) vipExtraFlags.push({ guestId: g.guestId, extra: r.vipExtraPlusOnes });
  }
  const allergies = [...allergyMap.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([text, count]) => ({ text, count }));
  return { lines, total, diets, allergies, vipExtraFlags };
}

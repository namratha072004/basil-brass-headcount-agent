// TEST-ONLY reader (READER_PROVIDER=mock): crude keyword rules so the app can be exercised offline with no API key.
// NOT the AI, NOT for production, and the dashboard shows a banner when it is on. Real accuracy comes from Gemini + evals.
import type { ParsedReply, Reader } from "./types";

const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5 };

export function mockParse(text: string): ParsedReply {
  const t = text.toLowerCase();
  const base: ParsedReply = { attendance: "unclear", plus_ones: null, people: [], allergy_unclear: false, speaks_for_others: false, reasoning: "mock reader" };
  if (/(stop (emailing|mailing|contacting)|unsubscribe|leave me alone|do not (email|contact)|don'?t (email|contact))/.test(t)) return { ...base, attendance: "opted_out" };
  if (/(can'?t make it|cannot (make|come|attend)|not coming|won'?t be able|unable to (attend|come)|sorry,? (i )?can'?t|will not (be )?(come|attend))/.test(t)) return { ...base, attendance: "declined" };
  if (/(maybe|not sure|let me check|might|perhaps|\?)/.test(t) || !/(yes|will come|i'?ll be there|count me in|coming|attend|confirm|will be there)/.test(t)) return base;
  let plus: number | null = null;
  if (/(alone|just me|only me)/.test(t)) plus = 0;
  else if (/(wife|husband|spouse|partner|friend|colleague|girlfriend|boyfriend|plus one|\+1)/.test(t)) plus = 1;
  const n = /(?:bring(?:ing)?|with)\s+(\d+|one|two|three|four|five)\s+(?:guests?|people|friends?|colleagues?)/.exec(t);
  if (n) plus = WORDS[n[1]!] ?? Number(n[1]);
  const count = (plus ?? 0) + 1;
  const diet = /non[- ]?veg/.test(t) ? "non_veg" : /jain/.test(t) ? "jain" : /\bveg/.test(t) ? "veg" : "not_stated";
  const both = /\bboth\b|\ball\b/.test(t);
  const allergy = /allergic to ([a-z ]+?)(?:[.,]|$| and )/.exec(t)?.[1]?.trim() ?? null;
  const people = Array.from({ length: count }, (_, i) => ({ diet: (both || i === 0 ? diet : "not_stated") as ParsedReply["people"][number]["diet"], allergy: i === count - 1 && allergy ? allergy : null }));
  return { ...base, attendance: "coming", plus_ones: plus, people };
}

export const mockReader: Reader = { name: "mock", async read(text) { return { status: "ok", parsed: mockParse(text) }; } };

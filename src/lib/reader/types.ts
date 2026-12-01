// The Reply Reader contract. The ONLY AI step in the system. Input: reply text only (never names or emails).
import { z } from "zod";

export const PersonSchema = z.object({
  diet: z.enum(["veg", "non_veg", "jain", "not_stated"]),
  allergy: z.string().trim().min(1).max(100).nullable(),
});

export const ParsedReplySchema = z.object({
  attendance: z.enum(["coming", "declined", "unclear", "opted_out"]),
  /** null = the reply does not say (O10: counts as 0, shown as "not stated") */
  plus_ones: z.number().int().min(0).max(50).nullable(),
  /** index 0 is the guest, then each plus-one */
  people: z.array(PersonSchema).max(51),
  /** an allergy was mentioned but could not be pinned down: flag to the host, never guess */
  allergy_unclear: z.boolean(),
  /** the reply seems to speak for other invited guests too (O12) */
  speaks_for_others: z.boolean(),
  reasoning: z.string().max(400).optional(),
});
export type ParsedReply = z.infer<typeof ParsedReplySchema>;

export type ReaderOutcome =
  | { status: "ok"; parsed: ParsedReply }
  | { status: "unavailable"; reason: string }; // key missing, kill switch, 3 failed retries: the reply goes to host review

export interface ReadContext {
  eventPk?: string;
  replyId?: string;
}

export interface Reader {
  name: string;
  read(replyText: string, ctx?: ReadContext): Promise<ReaderOutcome>;
}

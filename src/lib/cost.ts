// Cost and burn module. ALL thresholds are ASSUMED (Mihir's example scale) and live in env.
import type { Sql } from "./db/sql";

export const thresholds = () => ({
  alertDay: Number(process.env.COST_ALERT_INR_PER_DAY || 1000),
  killDay: Number(process.env.COST_KILL_INR_PER_DAY || 10000),
  monthBudget: Number(process.env.COST_MONTHLY_BUDGET_INR || 30000),
  inPerM: Number(process.env.GEMINI_INPUT_INR_PER_M || 26.4),
  outPerM: Number(process.env.GEMINI_OUTPUT_INR_PER_M || 220),
});

export const costOf = (inTok: number, outTok: number) => {
  const t = thresholds();
  return (inTok * t.inPerM + outTok * t.outPerM) / 1_000_000;
};

export async function logLlmCall(sql: Sql, a: { eventPk?: string; replyId?: string; model: string; inTok: number; outTok: number; ok: boolean; error?: string; attempt: number }) {
  await sql.query("insert into llm_calls (event_pk, reply_id, model, input_tokens, output_tokens, cost_inr, ok, error, attempt) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)", [
    a.eventPk ?? null, a.replyId ?? null, a.model, a.inTok, a.outTok, costOf(a.inTok, a.outTok), a.ok, a.error ?? null, a.attempt,
  ]);
}

export async function spend(sql: Sql) {
  const [r] = await sql.query<any>(
    `select coalesce(sum(cost_inr) filter (where created_at >= date_trunc('day', now())), 0)::float as today,
            coalesce(sum(cost_inr) filter (where created_at >= date_trunc('month', now())), 0)::float as month,
            count(*)::int as calls, coalesce(sum(input_tokens),0)::int as in_tokens, coalesce(sum(output_tokens),0)::int as out_tokens
       from llm_calls`);
  return r as { today: number; month: number; calls: number; in_tokens: number; out_tokens: number };
}

/** Kill switch: at the daily kill threshold, AI calls stop; replies go to host review (handled by the caller). */
export async function guardAllowsCall(sql: Sql): Promise<{ ok: true } | { ok: false; reason: string }> {
  const t = thresholds();
  const s = await spend(sql);
  if (s.today >= t.killDay) return { ok: false, reason: `cost kill switch: today's AI spend Rs ${s.today.toFixed(2)} reached the limit Rs ${t.killDay}` };
  return { ok: true };
}

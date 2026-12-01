# Cost model and effort log

All rupee figures marked ASSUMED or ESTIMATE are not measured. They are replaced with real logged numbers from `llm_calls` as soon as a Gemini key exists (stage 4 and 6). Nothing here is a real run yet.

## Inputs
| Item | Value | Source |
|---|---|---|
| Events per month | about 15 | case |
| Guests per event | 40 to 120 | case |
| Baseline loss | Rs 40,000 to 60,000 per wrong event; 1 event in 3 wrong; about 5 events a month; about Rs 2.0 to 3.0 lakh a month | case, DERIVED (15 / 3 x 40k to 60k) |
| Reader model | `gemini-3.5-flash-lite` (stable, no shutdown date announced on 2026-12-01) | Google models and deprecations pages |
| Price | USD 0.30 per 1M input tokens, USD 2.50 per 1M output tokens (paid tier; a free tier exists) | Google pricing page, 2026-12-01 |
| Exchange rate | Rs 88 per USD | ASSUMED |
| Tokens per reply | about 700 in (instruction + one reply), about 80 out | ESTIMATE |
| LLM calls per guest | about 1.5 (some replies need a clarification round) | ESTIMATE |

## Cost per call (ESTIMATE)
700 x Rs 26.4 / 1M + 80 x Rs 220 / 1M = Rs 0.0185 + Rs 0.0176 = about Rs 0.04 per reply.

## Cost table
| | Per event (120 guests) | Per month now (15 events) | Per month at scale (assume 5x: 75 events) |
|---|---|---|---|
| LLM calls | about 180 | about 2,700 | about 13,500 |
| LLM cost | about Rs 7 | about Rs 100 | about Rs 500 |
| Email (Gmail API) | Rs 0 (quota only) | Rs 0 | Rs 0 (Workspace limit 2,000 mails/day per user: at scale use a bulk provider) |
| Hosting + database | Rs 0 (free tiers) | Rs 0 | likely a paid tier |
| Human baseline (loss avoided) | n/a | Rs 2.0 to 3.0 lakh a month lost today | n/a |

Saving as a percentage: if the system removes ALL headcount errors, the loss avoided is about Rs 2 to 3 lakh a month against about Rs 100 of AI cost, so the AI cost is about 0.04% to 0.05% of the baseline loss (ESTIMATE). Realistic: errors will not fall to zero; accuracy is measured with the actual-attendance field (O17). Host time saved is not counted as a metric (Mihir: wrong frame).

## Thresholds in force (ASSUMED, Mihir's example scale, kept in env)
Alert Rs 1,000/day; kill switch Rs 10,000/day; monthly budget Rs 30,000 (30 x the alert). With about Rs 7 per event these will not trip in normal use; they exist to catch a runaway loop.

## Effort log (market-standard addition, not from Mihir)
Build effort per change versus the saving, so effort against return is visible. Hours are the owner's to fill; the agent can only count sessions.

| Date | Change | Claude Code sessions | Owner hours | Note |
|---|---|---|---|---|
| 2026-12-01 | Stage 0: skeleton and documents | 1 | (owner to fill) | no feature code |

# 0002. Reply Reader model: Gemini Flash-Lite, id in env
Status: accepted
Date: 2026-12-01

## Context
Guests reply in free text. Mihir's rule: cheapest model first, escalate only if evals fail; never use a deprecated model; keep the id in env. Verified on 2026-12-01 (Google models and deprecations pages): `gemini-3.5-flash-lite` is Stable with no shutdown date announced; `gemini-3.1-flash-lite` is Stable but has a shutdown date of 7 May 2027; `gemini-2.5-flash` shuts down 1 Dec 2026; `gemini-2.0-flash` already shut down. Price of 3.5 Flash-Lite: USD 0.30 / 2.50 per 1M input / output tokens, plus a free tier.

## Decision
Default `GEMINI_MODEL=gemini-3.5-flash-lite`, temperature 0, strict JSON validated by our own Zod schema (we do not trust the model to follow the schema). "unclear" is a valid answer and must be chosen over guessing. Only the cleaned reply text is sent, never names or emails. Retry cap 3, then the reply goes to host review. If evals fail, escalate by changing the env var to a stronger Gemini model (`gemini-3.8-flash`, Stable, about 2.5x the price). The maker-checker for evals uses a different provider (Anthropic).

## Consequences
Cheap (about Rs 0.04 a reply, ESTIMATE). Risk: model deprecation (owner watches the deprecations page; the model id is one env var); the Gemini API surface is changing (docs now show an "Interactions" API next to generateContent), so the HTTP call is isolated in one file and must be re-verified at stage 4. Reader accuracy is unmeasured until a key exists.

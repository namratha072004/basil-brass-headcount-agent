# Runbook: when it breaks

Debug in this order:
1. Recent code changes: `git log --oneline -20`, then the last CHANGELOG.md entries. Revert first, debug calmly after.
2. The AI layer: Reply Reader errors in `llm_calls` (ok=false) and `audit_log`; a deprecated or renamed model id (`GEMINI_MODEL`); a bad key; the cost kill switch (/admin/cost).
3. The database: connection errors, Neon compute suspended/over allowance (free tier), storage limits.
4. Hosting: Vercel limits and deployment status; whether the per-minute tick is reaching `/api/tick`.
5. External APIs: Gmail API (live mode) quota or OAuth expiry.

## Revert
- Code: `git revert <sha>`, push, wait for CI, Vercel redeploys. Or Vercel dashboard: promote the previous deployment.
- Data: migrations are additive only. To stop an event: event page > "Stop this event" (timers cancelled, no emails sent about it).
- To go back to manual chasing (kill switch action): set `EMAIL_MODE=dry_run` in Vercel (nothing leaves the system) and tell the host.

## Alerts and owner
- Owner of the headcount: the event host. Owner of the build: the project owner (student).
- Alerts: host emails (`[EV-xx] ...`), banners on the dashboard (needs-review count, cost alert), `/admin/cost`. No external paging in V1 (honest gap, see GUARDRAILS.md).
- Early kill switch tripped (host corrects more than 50% of lines, an email reached a decliner, a caterer email went without approval): HALT (set EMAIL_MODE=dry_run), root-cause analysis from `audit_log` + `outbox`, fix, add an eval for it, redeploy.

## Known failures
| Symptom | Likely cause | Fix |
|---|---|---|
| Replies pile up in "needs host review" with reason "reader unavailable" | Gemini key missing/expired, model id retired, or cost kill switch on | Check `llm_calls` errors; fix key/model in env; reply items can be re-processed from the dashboard once fixed. |
| Nothing happens after the window time | The per-minute pinger (cron-job.org) is not running or has the wrong URL/secret | Check the pinger's history; test with `curl -X POST -H "x-tick-secret: ..." <app>/api/tick`. Open the dashboard (it ticks every 20 s) or use "Tick now". |
| Invites slow in live mode | Gmail per-user send limit (about 60 a minute) | Expected; outbox drains every tick. |
| Upload rejected "EV-01 is still running" | Same event_id uploaded twice (O16) | Tick "replace the running event" on the upload form, or stop the old event first. |
| App errors on first load against the database | Connection string wrong (use the pooled Neon string) | Check `DATABASE_URL`; run `src/lib/db/schema.ts (SCHEMA_SQL)`. |
| First request after idle is slow | Neon compute resumes from suspend | Expected (about 1 s). |
| Gmail refresh token stops working | OAuth app in Testing status may expire tokens (NOT verified yet) | Re-authorise; move the OAuth app to production status. |

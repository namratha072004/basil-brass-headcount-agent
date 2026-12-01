# Deployment

Flow: local code -> GitHub (push every time) -> Vercel, deploys from the `main` branch after CI passes.

Host project: Vercel `mesa-ai1/basil-brass-headcount-agent`, production URL https://basil-brass-headcount-agent.vercel.app (verified open with no login). Git is connected: each push to main deploys. NOTE: Vercel deploys on push independently of CI; CI is the quality gate we read, not a Vercel block (to make it a hard gate, enable "Require status checks" via GitHub branch protection or Vercel's deployment checks).
Database: Neon project `basil-brass-headcount-agent` (id ancient-paper-86531492, aws-ap-southeast-1), pooled connection string in `DATABASE_URL`. The app creates its tables on first connection and does not need CREATE rights afterwards (ensureSchema checks first). (Moved from Supabase, ADR 0008.)

## Environment variable names (never values)
EMAIL_MODE, APP_BASE_URL, DATABASE_URL, GEMINI_API_KEY, GEMINI_MODEL, GEMINI_INPUT_INR_PER_M, GEMINI_OUTPUT_INR_PER_M, CHECKER_PROVIDER, ANTHROPIC_API_KEY, CHECKER_MODEL, COST_ALERT_INR_PER_DAY, COST_KILL_INR_PER_DAY, COST_MONTHLY_BUDGET_INR, TICK_SECRET, GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN, GMAIL_SENDER_ADDRESS. Optional: READER_PROVIDER (gemini default; `mock` is for tests only and shows a banner).

## Scheduler (minute-level timers)
Verified against Vercel docs on 2026-12-01: Vercel Cron Jobs on Hobby run once a day (+/-59 min); Vercel Schedules (beta) allow every 15 minutes on Hobby with a 15 minute jitter window. Windows here are minutes (template: gap 15, window 45), so Vercel Hobby cannot be the clock. Neon has no pg_net, so a database job cannot call the app (ADR 0008).
Chosen: an external per-minute pinger calling `POST /api/tick` with header `x-tick-secret: <TICK_SECRET>`. The tick endpoint is idempotent; due_at timestamps live in `scheduled_actions`. Safety nets already built: the open event page ticks every 20 s, and dry_run has "Tick now" plus a virtual clock.
**Owner step (2 minutes, cron-job.org free account):** create a cron job, URL `https://basil-brass-headcount-agent.vercel.app/api/tick`, schedule every 1 minute, request method POST, add a header `x-tick-secret` with the TICK_SECRET value from the Vercel env vars. A GitHub Actions schedule is NOT used: on a private repo it would burn the free Actions minutes.

## Manual steps only a person can do
1. Make the GitHub repo visible to graders before submission.
2. (Done) Neon project created and its pooled connection string stored in Vercel as `DATABASE_URL`; tables are created on first connection.
3. Import the GitHub repo into Vercel; add the env vars above; keep `EMAIL_MODE=dry_run` until Gmail OAuth exists.
4. Create the cron-job.org pinger described above.
5. Enable GitHub secret scanning and push protection (Settings > Code security).
6. Neon free: compute suspends after idle (first request is slightly slower); the project is not paused. Check the Neon console usage before the submission.

## Rollback
Vercel: Deployments > pick the last good deployment > Promote to Production (instant). Code: `git revert <sha>` and push (CI must pass). Database: migrations are additive; never drop tables in a migration. Tag each good release (`git tag v0.x`).

## Free-tier limits that could pause or break the app
- Neon free: compute scale-to-zero (cold start ~1 s); storage and compute-hour allowances apply (check console.neon.tech).
- Vercel Hobby: serverless function duration limit (keep each tick short: batch caps in config); 2 free deployments per Mihir's note; cron limits above.
- Gemini free tier: request limits (not stated on the pages read); a failed key shows as an error in the logs and sends replies to host review.
- Gmail API (live mode only): messages.send costs 100 quota units; per-user limit 6,000 units a minute, so about 60 sends a minute; Workspace accounts are limited to 2,000 messages a day (consumer @gmail.com daily limit NOT verified). Invites for 120 guests therefore take about 2 minutes; the outbox is drained by the tick with a per-tick cap.

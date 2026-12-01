# Deployment

Flow: local code -> GitHub (push every time) -> Vercel, deploys from the `main` branch after CI passes.

Host project: Vercel `mesa-ai1/basil-brass-headcount-agent`, production URL https://basil-brass-headcount-agent.vercel.app (verified open with no login). Git is connected: each push to main deploys. NOTE: Vercel deploys on push independently of CI; CI is the quality gate we read, not a Vercel block (to make it a hard gate, enable "Require status checks" via GitHub branch protection or Vercel's deployment checks).
Database: Supabase project ref pjcbkbgroegekychdcnd (ap-south-1). The app uses the limited role `bbapp` (full rights on the app tables via per-table RLS policies for that role only; the anon key sees nothing). The app does NOT create tables at runtime when they exist; the schema came from the migration `initial_schema` (same SQL as src/lib/db/schema.ts). Pooler: aws-0-ap-south-1.pooler.supabase.com:6543 (transaction mode; the direct db host is IPv6-only and cannot be used from Vercel).

## Environment variable names (never values)
EMAIL_MODE, APP_BASE_URL, DATABASE_URL, GEMINI_API_KEY, GEMINI_MODEL, GEMINI_INPUT_INR_PER_M, GEMINI_OUTPUT_INR_PER_M, CHECKER_PROVIDER, ANTHROPIC_API_KEY, CHECKER_MODEL, COST_ALERT_INR_PER_DAY, COST_KILL_INR_PER_DAY, COST_MONTHLY_BUDGET_INR, TICK_SECRET, GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN, GMAIL_SENDER_ADDRESS. Optional: READER_PROVIDER (gemini default; `mock` is for tests only and shows a banner).

## Scheduler (minute-level timers)
Verified against Vercel docs on 2026-12-01:
- Vercel Cron Jobs on Hobby: once per day, timing within the hour (+/-59 min). A per-minute expression fails the deploy.
- Vercel Schedules (beta): Hobby minimum is every 15 minutes, with a 15 minute jitter window.
- Windows here are minutes (template: gap 15, window 45), so Vercel Hobby cannot be the clock.
Chosen: Supabase pg_cron + pg_net calling `POST /api/tick` every minute with header `x-tick-secret: <TICK_SECRET>`. The tick endpoint is idempotent; due_at timestamps live in `scheduled_actions`. Extra safety nets: the event page calls the tick while it is open, and dry_run has a "Tick now" button. See docs/decisions/0003.
Setup SQL (run once in the Supabase SQL editor; replace the URL and secret):
```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('basil-brass-tick', '* * * * *', $$
  select net.http_post(
    url := 'https://YOUR-APP.vercel.app/api/tick',
    headers := jsonb_build_object('x-tick-secret', 'YOUR_TICK_SECRET', 'content-type', 'application/json'),
    body := '{}'::jsonb);
$$);
```
DONE for this project via the Supabase connector (job `basil-brass-tick`). Check it runs: `select * from cron.job_run_details order by start_time desc limit 5;` and `select status_code, content from net._http_response order by created desc limit 5;`.

## Manual steps only a person can do
1. Make the GitHub repo visible to graders before submission.
2. Create the Supabase project; copy the pooler connection string to Vercel `DATABASE_URL`. The app creates its tables on first request (idempotent migration), or run `src/lib/db/schema.ts (SCHEMA_SQL)` in the SQL editor.
3. Import the GitHub repo into Vercel; add the env vars above; keep `EMAIL_MODE=dry_run` until Gmail OAuth exists.
4. Run the pg_cron SQL above.
5. Enable GitHub secret scanning and push protection (Settings > Code security).
6. Keep Supabase from pausing: free projects pause after about a week of inactivity; the per-minute tick keeps it active, but check the dashboard before the submission.

## Rollback
Vercel: Deployments > pick the last good deployment > Promote to Production (instant). Code: `git revert <sha>` and push (CI must pass). Database: migrations are additive; never drop tables in a migration. Tag each good release (`git tag v0.x`).

## Free-tier limits that could pause or break the app
- Supabase free: projects pause after inactivity; 2 free projects per account; 500 MB database.
- Vercel Hobby: serverless function duration limit (keep each tick short: batch caps in config); 2 free deployments per Mihir's note; cron limits above.
- Gemini free tier: request limits (not stated on the pages read); a failed key shows as an error in the logs and sends replies to host review.
- Gmail API (live mode only): messages.send costs 100 quota units; per-user limit 6,000 units a minute, so about 60 sends a minute; Workspace accounts are limited to 2,000 messages a day (consumer @gmail.com daily limit NOT verified). Invites for 120 guests therefore take about 2 minutes; the outbox is drained by the tick with a per-tick cap.

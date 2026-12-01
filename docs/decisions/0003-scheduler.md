# 0003. Scheduler: Supabase pg_cron + pg_net every minute calling an idempotent /api/tick
Status: accepted; the pg_cron part is superseded by 0008 (Neon): an external per-minute pinger calls the same endpoint
Date: 2026-12-01

## Context
Windows and gaps are in minutes (template: gap 15, window 45). Serverless functions cannot sleep, so timers are stored as `due_at` timestamps and processed by a tick. Verified on 2026-12-01: Vercel Cron Jobs on Hobby run once a day with +/-59 minute precision (a per-minute expression fails the deploy); Vercel Schedules (beta) allow every 15 minutes on Hobby with a 15 minute jitter window. Neither can drive minute-level timers on the free plan.

## Decision
`scheduled_actions(due_at, type, done)` rows plus `POST /api/tick` (header `x-tick-secret`). The tick is idempotent: due actions are claimed once, every send is guarded by a unique outbox key (event, guest, type, sequence). The per-minute caller is Supabase pg_cron + pg_net (both available on Supabase). Safety nets: the open event page calls the tick, and dry_run has a "Tick now" button that can also advance a virtual clock (`events.clock_offset_seconds`) so a tester can run a whole event in a minute.

## Consequences
Easier: no paid Vercel plan; timers survive restarts. Harder: the cron job lives in Supabase (manual setup, owner must check it: RUNBOOK). Accuracy of timing is about one minute. Alternative if pg_net is unavailable: any external per-minute pinger (cron-job.org) hitting the same endpoint; no code change.

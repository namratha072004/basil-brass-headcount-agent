# 0008. Database host: Neon instead of Supabase (supersedes the host part of 0005 and the pg_cron part of 0003)
Status: accepted
Date: 2026-12-01

## Context
The owner has only two free Supabase projects left and wants them kept for other work; a Supabase project I created for this build used one of them. The owner chose Neon. The app talks to Postgres through the plain `pg` driver (ADR 0005), so only the connection string changes.

## Decision
Production database: Neon project `basil-brass-headcount-agent` (id ancient-paper-86531492, region aws-ap-southeast-1, pooled connection string, role neondb_owner). The app creates its tables on first connection (ensureSchema). The earlier Supabase project (ref pjcbkbgroegekychdcnd) is retired: its cron job was removed and the project paused (not deleted). Neon has no pg_net, so Supabase pg_cron cannot call the app. The per-minute clock is now an external pinger (cron-job.org, free) hitting `POST /api/tick` with the `x-tick-secret` header; the open event page still ticks every 20 s, and dry_run keeps "Tick now" and the virtual clock.

## Consequences
Same SQL, same code. Neon suspends idle compute (first request after idle is a little slower); it does not pause the project. Until the external pinger exists, timers only advance while someone has the dashboard open or presses Tick now; the owner must create the pinger (docs/DEPLOYMENT.md). A GitHub Actions schedule was rejected: on a private repo a 5-minute schedule would use about 8,600 Actions minutes a month against a 2,000 minute free allowance. Row level security is not used with Neon (the app is the only client and uses the owner role); no public API key exists to expose the tables.

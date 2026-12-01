# 0005. Database: Supabase Postgres via the pg driver; PGlite locally; personal data in its own table
Status: accepted (database host changed to Neon: see 0008)
Date: 2026-12-01

## Context
No Docker is available locally, but real tests need a real SQL engine. Mihir: Supabase by default; keep personal data (name, email) in a separate table; delete within 30 days of use (DPDP as taught); separate test and production data.

## Decision
Plain SQL, one schema file, run through a tiny `Sql` interface with two drivers: `pg` against Supabase's pooler connection string (production), and PGlite (Postgres in WASM, on-disk under `.data/`) for local dev, unit tests and evals. Row level security is enabled on every table with no policies, so the public anon key can read nothing; the server uses the connection string. Tables: events, guests (no personal data), guest_contacts (name, email only), inbound_replies, outbox, scheduled_actions, do_not_contact, host_review_queue, escalations, approvals, llm_calls, audit_log.

## Consequences
One query implementation runs everywhere (we test what we deploy). We do not use supabase-js, Supabase auth or storage. Staying portable means no Supabase-only SQL in app queries. A purge job for guest_contacts older than 30 days after use is required and tracked in GUARDRAILS.md.

# Changelog
All notable changes to this project are recorded here, newest first. Format: Keep a Changelog. Each entry: what, why, how, guardrails affected, how to revert.

## [Unreleased]

### Added
- Project skeleton and documents (stage 0, FIRST TASKS). What: AGENTS.md, CLAUDE.md, README.md, CHANGELOG.md, docs/ (PROJECT_CONTEXT, GUARDRAILS, DEPLOYMENT, RUNBOOK, ARCHITECTURE, COST, decisions/0001 to 0007), .env.example, .gitignore, package.json with lockfile, tsconfig, CI workflow, evals/ and prompts/ folders, samples/BasilBrass_Input_Template.xlsx (copy of the owner's template). Why: the prompt requires these before any feature code so any future session or Claude account can pick the repo up cold. How: written by hand for this project; dependencies installed with npm (SheetJS from the vendor tarball). Guardrails affected: none yet (audit table created, all rows start as "missing" or "planned"). Revert: delete the folder; nothing else was touched.

- Stage 1, data model and intake. What: Postgres schema (events, guests, guest_contacts, inbound_replies, outbox, scheduled_actions, do_not_contact, host_review_queue, escalations, approvals, llm_calls, audit_log; RLS on, no policies), `Sql` interface with pg (Supabase) and PGlite (local/tests) drivers, SheetJS parsing, full intake validation (missing sheet, empty list, missing email, empty host_email, O4 capacity < 2 per VIP, O13 duplicates / vip values / numeric / window < gap / window > 120 warning), createEvent (timers as due_at rows, O11 reminder spacing, O16 running-event block). Why: bad files must stop everything before any guest is touched; timers must survive serverless restarts. How: src/lib/{db,intake,engine,config.ts}, tests/{intake,db}.test.ts (26 tests). Guardrails affected: nothing-to-guests-on-bad-file (weak, validated), personal-data-apart (weak), fail-loudly (weak). Revert: git revert this commit; no data exists yet.

- Stage 2, pure logic. What: seat allocator (D1 two seats reserved per VIP; D2 partial fit, guest first; D3 release of empty reserved VIP seats at close; D4 VIP + one plus-one only, extras flagged), final tally (case line format, total, per-person diet counts, allergy counts, "Not stated"), Final headcount and ESCALATION composers in the single templates file. Why: the rules that decide money must be testable pure functions with no AI. How: src/lib/logic/{types,seating,tally}.ts, src/lib/templates.ts, tests/{seating,templates}.test.ts (20 new tests incl. random property tests). Guardrails affected: capacity-never-exceeded (present). Revert: git revert this commit.

### Changed

### Deprecated

### Removed

### Fixed

### Security
- .gitignore excludes .env, key files and token files; .env.example holds names only. Why: no secrets in the repo (guardrail). Revert: not applicable.

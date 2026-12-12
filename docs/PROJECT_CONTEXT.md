# Project context (current state)

Last updated: 2026-12-01 by Claude Code (Sonnet 5.5) session 1, on the owner's MacBook

## Status
- Stage 0 (FIRST TASKS): done, pushed.
- Stage 1 (data model and intake): done. Schema (12 tables, RLS on), PGlite + pg drivers, Excel parsing (SheetJS), full validation (case rule 13, O2, O4, O13), createEvent (persists event/guests/contacts, schedules timers as due_at rows, O11, O16). 26 unit tests pass. NOT yet built: upload page, host error email (stage 3 wires the validation-error template), invites.
- Stage 5 (dashboard, approval, routes): done. Full dry_run event verified over HTTP with the MOCK reader. 90 tests pass.
- Stage 4 (Reply Reader): wrapper, prompt v1, cost guard done and tested with FAKE http; real Gemini call and reader evals NOT run (no key).
- Stage 3 (engine): done and tested with a SCRIPTED reader (75 tests pass). Live Gmail adapter is written but never run. Reply Reader (Gemini) is stage 4.
- Stage 2 (pure logic): done. Seat allocator (src/lib/logic/seating.ts: D1 to D4, recomputed each time, throws if capacity is ever exceeded), final tally (tally.ts), Final headcount + ESCALATION composers (src/lib/templates.ts, which will hold ALL email templates). 46 unit tests total pass (20 new: evals 11-14, 18-23, 25, 26, 31-34 at logic level, 500-case random capacity property, order-stability property).
- DEPLOYED (2026-12-01): https://basil-brass-headcount-agent.vercel.app (Vercel team mesa-ai1, project basil-brass-headcount-agent, production from main). Opens with no login (HTTP 200). Use ONLY this alias: the per-deployment *.vercel.app URLs are behind Vercel login. Database: NEON project `basil-brass-headcount-agent` (id ancient-paper-86531492, aws-ap-southeast-1, pooled string, owner role); tables are created by the app on first connection. (An earlier Supabase project was retired and paused; ADR 0008.) Secrets (DATABASE_URL, TICK_SECRET) are only in Vercel env vars and the owner's local scratch, never in git. EMAIL_MODE=live (real Gmail) as the production default since the professor tests real email; the upload form has a "Demo mode" tick box (dry_run). Gemini key is set and working. Live path verified end to end once (see CHANGELOG). The GitHub repo is now PUBLIC (2026-12-01, owner request; history scanned: no keys, tokens or passwords). Gmail OAuth is set up (send tested with a real email to the sender's own address); live mode is an owner-only per-upload switch guarded by LIVE_UPLOAD_CODE (in the owner's local .env and Vercel); default stays dry_run. Clock: Vercel Schedules every 15 minutes (beta, jitter) plus the 20-second dashboard tick.
- Clock: Vercel Schedules every 15 min (vercel.json) + dashboard tick every 20 s; a true per-minute pinger (cron-job.org) is optional and NOT set up (Neon has no pg_net). Owner step: create a cron-job.org job (every minute, POST https://basil-brass-headcount-agent.vercel.app/api/tick, header x-tick-secret = the TICK_SECRET value in Vercel). Until then timers advance only while a dashboard is open or Tick now is pressed. The old Supabase pg_cron job was removed.
- Prod DB hygiene: the production database is the fresh Neon one (empty before the first upload). The earlier Supabase smoke-test data is irrelevant now.
- Skill Step 0 note: the live playbook doc (Claude Docs id 04862188-...) could not be read from this session (access denied), so the snapshot inside `skills/mesa-ai-build-checks-and-guardrails/references/playbook-snapshot.md` (update log to 29 Nov 2026) was used. Nothing from the live doc is used.

## Components map (as built)
Target map (must match the code; updated when stages land). Source: BasilBrass_Components_Map.png.

| Actor | Stage | What it does | Built? |
|---|---|---|---|
| Event Host | Trigger | Uploads the Excel file (Guests + Event). The only trigger. | YES (home page + /api/upload) |
| Excel Intake | Input | Reads both sheets. Bad file: host told, nothing to guests. | YES (validate.ts + upload.ts; screen + host email; tested) |
| Event State | Context | Capacity, gap, window; per guest status, plus-ones, diet, reminders_sent, clarify_sent. | YES (stage 1): tables events, guests, guest_contacts, scheduled_actions etc. (src/lib/db/schema.ts) |
| Guests | Input | Reply by email in own words; the inbox passes each reply on. | YES in dry_run (inbound_replies + simulate form at stage 5); live inbox reading written, untested |
| Timer & Router (code, no AI) | Processing | due_at timers (reminder after gap, max 2, never two at once; window close), match reply to guest (Gmail thread, then reference code, then sender + [EV-xx]; ambiguous to host review), skip declined/opted-out. | YES (engine/tick.ts, replies.ts; tested) |
| Reply Reader (LLM) | AI | Reads free text: coming, plus-ones, Veg/Non-veg/Jain, allergy, opt-out, unclear. | YES in code (stage 4: reader/gemini.ts, prompts/reply-reader.v1.md); live call UNVERIFIED, no key |
| Seat Allocator (code, no AI) | Output | 2 seats per VIP, then reply order within capacity, extra plus-ones waitlisted, release at close, final tally. | YES (stages 2-3, wired and tested) |
| Email Sender | Output | Invite, reminders, clarify, waitlist, seat-confirmed, moved-up, host decision; subject starts [EV-xx]; never a decliner; in live mode only to ALLOWED_RECIPIENTS (others BLOCKED and alerted). | YES (outbox.ts, allowlist.ts, templates.ts; tested) |
| Review Gate (Event Host) | Output (human gate) | Gets Final headcount and ESCALATION; sees dashboard; approves or holds. | YES (stage 5: dashboard + /e/[token]/approve; tested) |
| Caterer | Output | One email, total headcount only, after approval. | YES (engine/approve.ts; tested: once, total only, subject [EV-xx]) |

Flow: Event Host to Excel Intake to Event State to Timer & Router. Guests to Timer & Router. Timer & Router to Reply Reader to Seat Allocator to Email Sender to Review Gate to Caterer. The email loop is described, not drawn.

## Open decisions (O1 to O17): current behaviour
Each is the conservative behaviour behind ONE config constant (src/lib/config.ts) or a `// DECISION PENDING O<n>` comment. All are one-line changes. "Planned" means the stage that implements it; the table is updated when each lands.

| # | Decision | Behaviour implemented / planned | Where | Stage |
|---|---|---|---|---|
| O1 | Caterer address and approval without a login | Optional `caterer_email` column in Event sheet; if absent the approve page asks the host to type it. The Final headcount email carries a single-use approval link (random token, only its SHA-256 hash stored). Dashboard is at an unguessable URL. While a VIP escalation is open: red warning and an explicit acknowledgement tick before Approve works. | config `APPROVAL`, approvals table | 5 |
| O2 | host_email empty | Nobody to email: loud error on the upload screen and in the log; nothing to guests. BUILT (validation + test); screen at stage 5. | intake validation | 1 |
| O3 | ESCALATION timing | Sent at window close. Send point is ONE function `sendEscalations()`. | engine/close | 3 |
| O4 | Capacity < 2 seats per VIP | Invalid file: "capacity is smaller than two seats per VIP". Host told, nothing to guests. BUILT + tested. | intake validation | 1 |
| O5 | Seat-confirmed email | Sent to every guest whose seat is reserved, VIPs who say yes included. All templates in ONE file (src/lib/templates.ts). | templates | 3 |
| O6 | Reply order and changed answers | Reply order = time of the first reply that made the guest clearly attending. A later change is NOT auto-resolved: guest goes to "needs host review", earlier state kept until the host decides. | engine/replies | 3-4 |
| O7 | Clarifying email vs reminders | Clarify does NOT count toward the 2 reminders. Unanswered at close = not attending. | engine | 3 |
| O8 | Status labels | Unclear after one clarification shows NO_REPLY; opted-out shows DECLINED (both 0 seats). One config map `REPLY_STATUS_TO_LABEL` (BUILT in config.ts; allocator tested). Silent or unclear VIPs are escalated (both are "VIP not counted"). | config | 2 |
| O9 | Reply from a guest who already declined/opted out | Never emailed back. Logged and shown on the dashboard (and in host review). No LLM call spent. | engine/replies | 3 |
| O10 | "Yes" with nothing on plus-ones/diet | plus_ones = 0 shown as "not stated". Person with no stated diet counted under "Not stated". Never guess a diet. | reader + tally | 2, 4 |
| O11 | Second reminder spacing | Second reminder one gap after the first. Only reminders due strictly before close are scheduled, so a long gap means fewer than two. | engine/schedule | 3 |
| O12 | Messy mail | Bounces, out-of-office, unknown senders, one reply covering several guests: never counted; logged and put in "needs host review". No limit on plus-ones except capacity. | engine/replies | 3-4 |
| O13 | File rules beyond the case | Block file (host told, nothing to guests) on: duplicate guest_id or email; vip not Yes/No (case-insensitive, blank = No); non-numeric or zero capacity/gap/window; window shorter than gap. Window above 120 minutes: warn only. BUILT + tested (window equal to gap: warning, no reminder). | validate | 1 |
| O14 | Replies after close | Not counted. Logged and shown on the dashboard. | engine/replies | 3 |
| O15 | Email route and testing | Adapter interface with `dry_run` (DEFAULT; Mailbox view, Simulate guest reply form, Tick now; NOT part of the case) and `live` (Gmail API with OAuth). `live` stays disabled until keys are added. | email adapter | 3 |
| O16 | Several events at once | Everything keyed by event_id. Reply matched by sender address plus the `[EV-xx]` prefix. Ambiguous match goes to "needs host review". Re-upload of a still-running event_id is blocked unless the host ticks "replace" (stops the old event's timers; no email sent about it). createEvent BUILT + tested; form tick at stage 5. | engine | 1, 3 |
| O17 | Named owner and accuracy | Named owner: the event host. Optional "actual attendance" field on the dashboard so accuracy can be measured later. | dashboard | 5 |

### C4 audit (Prompt 2): the file drives everything
Audited 2026-12-01; result and fixes in CHANGELOG ("Fixed"). Guard: tests/no-hardcoding.test.ts. Rules now: every upload creates a NEW event; two events (even with the same event_id) never share or overwrite data; gap, window, capacity, host and caterer addresses, guest list and VIP flags come only from the file (caterer also typeable at approval); the only fixed values are the case's rules (2 reminders, 1 clarification), the owner's D1 (2 seats per VIP) and the 120-minute window warning.

### Interpretations and conflicts logged (rule conflicts surfaced, not silent)
0. CONFLICT, Prompt 1 O16 vs Prompt 2 C4: O16 blocked a second upload of a still-running event_id (unless "replace"). C4 says every upload creates a new event and never overwrites another, and says it overrides Prompt 1. Followed C4. Consequence: a live reply from one address that matches TWO running events with the same event_id is still sent to the host's review list as ambiguous (never guessed).
0b. INTERPRETATION: Prompt 2 says gap must be shorter than the window; Prompt 1 O13 blocks only window SHORTER than gap. Kept O13: window equal to gap is accepted with a warning (no reminder can fire). Tell me if equal should be rejected.
0c. CONFLICT, owner decision (live by default, 1 Dec) vs Prompt 2 C4 (valid upload auto-starts in dry_run; live asks one confirmation): production is currently EMAIL_MODE=live; the upload page asks one confirmation tick in live mode, and the API starts immediately. An outside AI tester cannot read a real inbox or click the emailed approval link, so it can only fully test in dry_run (Demo mode tick box). Recommendation: set EMAIL_MODE=dry_run in Vercel for the submission.

1. CONFLICT, case vs D9: the case says the system "never contacts the caterer"; owner decision D9 overrides: one number-only email after host approval. Followed D9. Known conflict, logged here and in docs/GUARDRAILS.md.
2. INTERPRETATION, eval 20 vs D3: eval 20 says a VIP who declines "before close" has seats released to the waitlist. D3 says release happens at window close, before the final headcount is built. Followed D3: the declined VIP's seats are released at close, and promoted guests get the moved-up email then.
3. INTERPRETATION, rule 3 "reminder after the gap": read as first reminder at first-email time + gap (O11 sets the second one a gap later).
4. INTERPRETATION, the case says the VIP "hasn't replied": a VIP who replied but stayed unclear after one clarification is also shown NO_REPLY (O8) and is escalated, because the VIP is not counted either way and the host should decide.
5. INTERPRETATION, window start: the window runs from the upload time (invites are queued at upload; in live mode sending 120 invites can take a few minutes because of Gmail's per-user send rate).
6. D4 wording: extra plus-ones of a VIP (beyond one) are neither seated nor waitlisted; they appear as a "host's call" flag in the Final headcount email and on the dashboard.
7. Final headcount email: the guest lines are exactly the case format. A short "Notes for the host" block (VIP extra plus-ones, allergy flags, review items) and the approval link come after the dietary counts.

## Latest verified state (2026-12-01, end of session)
- Production (main): external test against the deployed site passes 53 of 53 cases (docs/TEST_REPORT.md; run `python3 evals/external_uat.py`). Unit tests 97, deterministic evals 37/37.
- Prompt 2 (dashboard redesign) is on the branch `dashboard-v2`, NOT merged or deployed: tokens + contrast check, new board/tabs, upload validation card, guest timeline, /design gallery. Playwright+axe pass for upload, board, mailbox/simulate and guest screens at desktop and phone; the close-out/alerts/approve screen test does not pass yet (not investigated). Merge only after that passes.

## Open issues and next steps
- Stage 1 to 6 per BasilBrass_Claude_Code_Prompt_1.md section O2.
- Gemini request/response format must be checked against current Google docs at stage 4 (the docs site now redirects to aistudio.google.com and shows a new "Interactions" API next to the old `generateContent`). Reply Reader evals need a Gemini key and a second-provider key; not available yet, so those cannot be run (honest status in GUARDRAILS.md).
- Gmail OAuth scopes and refresh-token expiry rules not yet verified (docs pages not read). Verify before enabling `live`.
- Neon DB and Vercel project exist. Owner still needs: the cron-job.org pinger and the Gemini key (manual steps below).

## Keys and accounts needed (names only, never values)
GitHub (account: namratha072004, `gh auth login` done); Neon project (DATABASE_URL pooled connection string); Vercel account and project; GEMINI_API_KEY; second-provider key for the evals checker (ANTHROPIC_API_KEY); live email only: GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN, GMAIL_SENDER_ADDRESS; TICK_SECRET (self-generated). See .env.example.

## Manual steps only the owner can do
0. DONE by Claude with the owner's access: GitHub repo, Neon project, Vercel project + env vars + deploy. STILL OWNER-ONLY: Gemini API key into Vercel (GEMINI_API_KEY), making the repo visible to graders, the demo video, submission.
1. (Done) GitHub repo made public for the graders.
2. (Done) Neon project created; connection string is in Vercel as DATABASE_URL.
3. Create the Vercel project from the GitHub repo, add env vars (names in .env.example), confirm deploys from main after CI passes.
4. Add the per-minute pinger on cron-job.org with the TICK_SECRET (see docs/DEPLOYMENT.md).
5. Add GEMINI_API_KEY (and the checker key if you want the LLM evals).
6. Live email only: create the Gmail OAuth client and refresh token, set EMAIL_MODE=live.

## Session handoff
- 2026-12-12 (later): owner also removed the live confirmation step. A valid upload now starts at once and emails guests (ALLOWED_RECIPIENTS only). See CHANGELOG.
- 2026-12-12: owner removed the "Demo mode" checkbox from the upload form. A live server always runs live (summary card + one confirmation first); a server with live email off still shows a DEMO badge. The API still accepts demo=on for my test scripts only. See CHANGELOG "Changed (owner decision, 2026-12-12)".
- 2026-12-11: REVERSED the unique-event-ID block after mentor feedback (automated test failed: leftover test events made every valid sample upload a 422). A repeated event_id is accepted as a separate event and flagged (warning + duplicate_of + board banner); C4 holds again. Same ID twice in one file is still refused. See CHANGELOG "Fixed (mentor feedback ...)".
- 2026-12-03: added the "Edit guest list" tab (remove guest, add guest/VIP, make/unmake VIP). Not in the case; owner request. Removed guests are do-not-contact; the caterer flow is unchanged (host approves, total read at approval). See CHANGELOG "Added (owner request, 2026-12-03)".
- Owner decision 2026-12-01: event IDs are unique; a repeated event_id is rejected (conflicts with the older C4 rule; the decision wins per AGENTS.md). Escape hatch for tests only: ALLOW_DUPLICATE_EVENT_ID=true. Production does not set it. To re-run a sample file on production, stop the earlier event (Settings) or change the event_id.
- Latest (2026-12-01 night): Host alerts are action cards with Open/Handled states; sidebar is a flow; timeline redesign live. 169 unit tests, 26 screen tests pass locally. Owner will re-run the live email test themselves. Never send real email from here.
Last updated by: Claude Code (Sonnet 5.5), owner's MacBook, 2026-12-01
In progress (half-finished): nothing.
Next step: owner adds GEMINI_API_KEY (and optionally ANTHROPIC_API_KEY) in Vercel, then run `npm run evals:llm` (NOT yet written/run: reader-cases + maker-checker still to do), then record the demo video. (dashboard + approval + routes), stage 6 (evals, CI, deploy).
Gotchas the next session must know:
- The project lives in the subfolder `basil-brass-headcount-agent/` of BasilBrass_Events; the reference files stay in the parent folder and must not be edited.
- No Docker here: local database is PGlite (real Postgres in WASM), production is Neon Postgres via `pg`. SQL must stay portable between the two (no Supabase-only extensions in app queries).
- TypeScript is pinned to 5.x (7.x exists but Next 16 tooling expects 5.x).
- Schema lives in src/lib/db/schema.ts (not a .sql file) so it bundles on Vercel; it runs idempotently on first connection.
- SheetJS is installed from the vendor CDN tarball (the npm `xlsx` package is stale and has known vulnerabilities).

## Where to look
CHANGELOG.md, docs/decisions/, docs/GUARDRAILS.md, docs/DEPLOYMENT.md, docs/RUNBOOK.md, docs/ARCHITECTURE.md, docs/COST.md, evals/.


## Gap audit handoff (Prompt 3, Pass 1 done; see docs/GAP_AUDIT.md)
- Decisions taken (defaults, logged in ADR 0009): A1 one event per file, flag `ALLOW_MULTI_EVENT_FILE` default false (reverses the earlier multi-event change on the owner's own Prompt 3); A2 manual close-window button not built; A3 live confirmation applies to API callers too; A4 host Fix on a reply not built yet (Pass 2).
- Conflicts logged: Prompt 3 P2.1 wants the upload as the first screen, the owner earlier asked for a greeting page first (kept, upload one scroll away). Prompt 3 P3.8 wants the repo private, the owner earlier made it public (unchanged).
- Next (Pass 2): P1.8 reply matching by thread, P2.2 three-step indicator, P2.4 reply Fix, P2.5 mailbox filter tabs, P2.7 report page, P3.2 guardrails re-run, P3.4 reader evals with a second provider, P3.5 COST.md from real runs, P3.7 deletion job.

- Owner decisions (after the audit): several events = several uploads (one file per event); manual close built (A2 reversed); greeting page first; repository stays public.

## Sprint close (submission day)
- Components map as built matches the case map: single trigger (upload), Timer & Router and Seat Allocator are code, the Reply Reader is the only AI, the Review Gate (host) sits before the caterer. Additions that are not boxes on the map: recipient allowlist inside the Email Sender, manual close, host decision on a VIP's extra guests, report page.
- Decisions: allowlist blocks (never silently drops) and alerts the host; reply matching by Gmail thread first; one file is one event (several events = several uploads); greeting page first; repo public.
- Not done: host Fix on a misread reply, reader evals against a second provider, COST.md from real logged runs, 30-day data-deletion job.
- Owner decision (final): live is the default (the professor's AI tester cannot tick Demo); the allowlist ALLOWED_RECIPIENTS must be set in Vercel or live mode sends nothing; `*` opens it for every address.
- Open decision O18 (exploratory testing): more than 10 plus-ones in one reply goes to host review (constant MAX_PLAUSIBLE_PLUS_ONES in src/lib/config.ts).
- Screens added after comparing with a friend's app (ideas only, own design): System health, Needs attention, All events table, Excel download.

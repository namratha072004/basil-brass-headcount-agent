# Guardrail audit

Last audited: 2026-12-01 (sprint, after the allowlist, thread matching and report page) (rows move to "present" only after code exists and a test or eval proves it)

Status values: present / weak / missing. "Planned (stage N)" counts as missing until built.

| Guardrail | Status | Where enforced | Note |
|---|---|---|---|
| Fails loudly, never silently | present (sheet, row and column errors; audit_log; host alerts; blocked mail alerts) | intake validation, audit_log table, host emails, dashboard banners | Every failure path writes audit_log AND tells the host (screen and/or email). |
| Human review before consequential action | present (stage 5; evals 17, 28-30 tested) | approvals table, approve page | Caterer email needs a host click via single-use link; VIP escalation needs an acknowledgement tick; Hold button. |
| Kill switch, early (owner: event host) | weak: decliner/opt-out and caterer-without-approval rules are enforced in code and tested; the "host corrects more than 50% of lines" counter is not built because the host Fix on a reply is not built | dashboard counters, RUNBOOK | Host corrects more than 50% of lines in a final list; any email to a decliner/opt-out; any caterer email without approval. Action: halt, root-cause analysis, fix, redeploy. |
| Kill switch, lagging (owner: agency owner) | weak: documented; the actual-attendance field exists (O17) but nobody has measured a month of losses yet | docs/COST.md, RUNBOOK | Monthly over-order losses rise above the Rs 2 to 3 lakh baseline (derived). Measured from the actual-attendance field (O17). |
| Cost kill switch | present in code (guardAllowsCall, tested); alert display at stage 5 | llm_calls table, /admin/cost, cost guard before every LLM call | Alert Rs 1,000/day, kill Rs 10,000/day, monthly budget 30x alert. ALL ASSUMED (Mihir example scale). Kill stops AI calls, routes replies to needs-host-review, tells the host. |
| Retry cap on every loop | present (reminders 2, clarify 1, LLM 3, email 3) | config RETRY_CAPS | Reminders 2, clarify 1, LLM retries 3, email send retries 3, tick batch size capped. |
| Rule conflicts surfaced and logged | present (docs) | docs/PROJECT_CONTEXT.md "Interpretations and conflicts logged" | Known conflict: case says never contact caterer; D9 overrides (host-approved, number only). |
| Token and cost logging | present (llm_calls; /admin/cost page at stage 5) | llm_calls table | model, input tokens, output tokens, cost (INR) per call. |
| Secrets only in .env, .gitignore set | present (prod secrets only in Vercel env; .env.local from `vercel link` is git-ignored) | .gitignore, .env.example | Checked before every push (diff scan). Secret scanning: enable GitHub push protection (manual step). |
| Evals exist and pass before deploy | present for deterministic (37/37 pass, in CI); WEAK for the AI half | evals/, CI | Deterministic evals in CI; Reply Reader evals need keys (see below). |
| Never email a decliner or opt-out | present (stage 3; evals 6, 7 as scenario tests) | do_not_contact table checked inside the single send function | Check lives in the one function that sends; eval 6 and 7 critical. |
| Never contact the caterer without host approval | present (stage 5; tested) | approvals table, send_caterer_headcount tool | Approving twice sends once (idempotency key). Eval 17, 28, 29. |
| Nothing to guests on a bad file | present (validation tests + engine tests for evals 2-5 show zero guest emails) | src/lib/intake/validate.ts returns ok=false and no event/guests objects, so nothing can be created | Whole-file block, all errors collected. |
| No answer beats a wrong answer; unclear stays unclear | missing (stage 4) | reader prompt, schema validation, review queue | Reader may answer "unclear"; failures after 3 retries go to review, never auto-decided. |
| Capacity never exceeded | present (stage 2) | allocateSeats throws if seatsUsed > capacity; 500-case random property test; evals 11, 12 | Guests and plus-ones together. |
| Idempotent sends | present (stage 3; double-tick test) | outbox.idempotency_key unique | (event, guest, type, sequence). |
| Personal data apart, out of prompts | weak (stage 1 done: guests table holds no name/email, tested; reader part at stage 4) | guest_contacts table; reader receives reply text only | Delete guest personal data within 30 days of use (documented requirement, India DPDP as taught); purge job planned. |
| Test and production data separate | weak: local/test use PGlite, prod uses its own Neon project (empty until the first real upload) | separate Supabase project/DB; dry_run flag on every outbox row | Local dev uses PGlite, never the production database. |
| Allergy handling | missing (stage 2, 4) | reader flags unclear allergy; review queue | A wrong allergy count is a safety risk: unclear mention flagged to host, never guessed. |
| The uploaded file drives everything (nothing event-specific hard-coded; every upload a new event) | present (C4 audit; tests/no-hardcoding.test.ts runs 3 different events in one DB and scans the source) | intake, createEvent, templates, UI read only the file | Case rules (2 reminders, 1 clarify, 2 seats per VIP, 120-minute warning) are the only fixed values. |
| Friction where judgment matters | present (stage 5: ack tick, Hold, single event approve) | approve page | No select-all approve; open-escalation acknowledgement. |
| Builder liability: requirements re-checked | planned | PROJECT_CONTEXT conflicts list | Requirements re-read against the case at each stage. |

## Five trust parameters (Mihir, 28 Nov): scoring plan
Scores are filled at stage 6 from what was actually built (1 = weak, 5 = strong). Stage 0 is a plan only.

| Parameter | Plan in this build | Score |
|---|---|---|
| Predictable | Host is told before anything changes (Final headcount email, escalation, "needs review" list); a Hold button gives a way back before approval. | pending |
| Honest | Unclear and needs-review counts are shown on the dashboard, never hidden; "not stated" is shown, not guessed. | pending |
| Verifiable | Every guest line links to the reply text and what was understood from it. No black box. | pending |
| Responsive | Event page shows status, timeline, next timer and progress while the event runs. | pending |
| Recoverable | Hold before approve; human path for failures (review queue); per-step resume. | pending |

Trust from behaviour: audit_log records `verify_open` each time the host opens a guest's reply/parse view (a falling rate over time suggests growing trust).

## Reply Reader evals status
Not yet written as a harness and NOT run (no Gemini key and no second-provider key in this environment). Will be reported honestly at stage 6.
| Recipient allowlist (live mode) | present (tests/allowlist.test.ts) | `src/lib/email/allowlist.ts`, `flushOutbox` | `ALLOWED_RECIPIENTS` env, never in git (exact addresses, `@domain`, or `*` chosen by the owner). A live send to an address not on the list is BLOCKED, recorded in the outbox, shown in the Emails tab and alerted to the host; empty list sends nothing. Demo rows never touch it. |
| Live is the production default (owner decision); since 2026-12-12 there is NO confirmation step, the upload starts at once; ALLOWED_RECIPIENTS is the only safety net | present (tests/safety.test.ts) | upload form, `liveGuard.ts`, allowlist | The server mode decides (an automated tester cannot tick Demo). The form shows how many real emails and the first three addresses and asks for one confirmation; the allowlist is the safety net. Demo is an option. |
| No real email in demo mode | present (tests/safety.test.ts) | dry-run adapter | Test stubs `fetch` and the live adapter to fail on any call across a full event incl. approval. |
| Guest emails masked on screen | present (tests/allowlist.test.ts) | `MaskedText`, `MaskedEmail` | Hidden until the host clicks. Emails are also absent from the CSV and the per-guest table. |
| Human gate before the caterer | present (tests/approve.test.ts, audit-testfiles.test.ts) | approve page, single-use token | One email, total only, once; blocked while a silent-VIP alert is not acknowledged; Hold. The dashboard Approve button mints a fresh token. |
| Reply matching | present (tests/matching.test.ts) | `matchReply` | Gmail thread first, then reference code, then sender + [EV-xx]; ambiguous goes to host review, never guessed. |
| Secrets and personal data | present (scan in this sprint: 0 real addresses or keys in tree and history) | `.gitignore`, Vercel env | `.env*`, `test_files/`, real-address spreadsheets ignored. |
| Manual close and cancel | present (tests/hostcall.test.ts) | Settings tab | Confirmation tick; replies already received are read first; the caterer still needs approval. Outside the case, logged. |
| Hostile or implausible input | present (tests/security.test.ts, tests/hostcall.test.ts, Playwright S12) | intake validation, reply handling, exports | Names with SQL/HTML/RTL/emoji stored as text; spreadsheet formulas neutralised in exports; a reply with more than 10 plus-ones goes to host review (O18); non-Excel, empty, garbage and oversize files refused; unknown links answer 404. |
| Security headers | present (scripts/smoke.py) | next.config.mjs | nosniff, no framing, no Referer (dashboard links carry a secret token), restricted permissions. |
| Health endpoint leaks nothing | present (tests/health.test.ts) | /api/health, /health | Counts and states only: no keys, no email addresses, no names. |

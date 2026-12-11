# Test strategy

Mapped to Atlassian's guide "Types of software testing" (https://www.atlassian.com/continuous-delivery/software-testing/types-of-software-testing), which lists: unit, integration, functional, end-to-end, acceptance, performance and smoke tests, plus exploratory testing, and says a good suite tries to break the app, is run from a terminal script so CI can run it on every push, and re-checks each bug fix in later releases. Every row names the tests and how to run them. Counts are from the audit run on 2026-12-11 (after the mentor reported that their automated test failed; root cause and fixes in CHANGELOG "Fixed (mentor feedback ...)").

**Audit result, 2026-12-11:** type check clean; 187 unit/integration tests; 37/37 evals (0 critical); Playwright 30 passed, 2 skipped, 0 failed (desktop and phone, axe); `evals/external_uat.py` 57/57 against a fresh production build and against the live site; negative and stress pass (malformed requests, 6 MB file, 20 parallel uploads, 10 simultaneous ticks) all handled.

| Type (guide) | What it means here | Evidence | Run it |
|---|---|---|---|
| **1. Unit** | Pure functions and single modules, fast: seat allocator (incl. property tests), tally, templates, intake validation, allowlist, reasons, CSV safety, masking | `tests/seating`, `tally`, `templates`, `intake`, `reason`, `allowlist`, `security` (187 unit and scenario tests in total) | `npm test` |
| **2. Integration** | Several parts together against a REAL Postgres (PGlite): engine + database, outbox + allowlist, reply matching + outbox thread ids, Reader wrapper with fake HTTP, Needs-attention and All-events SQL against the real schema | `tests/db`, `engine`, `matching`, `attention`, `reader`, `health` | `npm test` |
| **3. Functional** | The business rules from the case, checking outputs only: invite, max 2 reminders, one clarify, decliner never emailed, VIP seats, partial fit, release at close, Final headcount line format, ESCALATION, caterer after approval only | the 37-case eval table `evals/cases.ts` (13 critical) plus `tests/audit-testfiles.test.ts` on the owner's EV-01/02/03 and BAD files | `npm run evals` |
| **4. End-to-end** | A user's whole flow in a real browser, desktop and phone width, with accessibility (axe) checks | `ui-tests/screens.pw.ts` (13 flows x 2 widths) and `ui-tests/final-demo.pw.ts` (EV-01: upload, replies, close, Final headcount, report, approve, run on the LIVE site in demo mode) | `UI_BASE_URL=... npx playwright test` |
| **5. Acceptance** | Does the system meet the business requirements: the traceability table below, the external-evaluator run against the deployed site (valid and invalid files, API contract, same-file-twice) | `docs/TEST_REPORT.md` (57/57, run against the live site on 2026-12-11), `evals/external_uat.py` | `python3 evals/external_uat.py <url>` (demo mode only) |
| **6. Performance** | Response time under load / large data: 5,000-row file validated < 3 s; 5,000-guest allocation < 1 s and never above capacity; a full 120-guest event (upload, 100 replies, close, Final headcount) < 30 s. These budgets exist because a 120-guest upload once timed out | `tests/performance.test.ts`. Live pages answer in about 0.3 to 0.6 s after the database was moved next to the app (region sin1) | `npm test` |
| **7. Smoke** | Quick post-deploy check that the main pages, protected routes, security headers and bad-upload refusals behave | `scripts/smoke.py` (27 checks; `--upload` also starts ONE demo event and opens every page). Run against production after each deploy | `npm run smoke -- https://basil-brass-headcount-agent.vercel.app --upload` |
| **Exploratory** | Time-boxed, charter-based manual session to find non-obvious problems | `docs/EXPLORATORY_TESTING.md` (found and fixed: implausible plus-ones; unknown event link answering 200; Needs-attention page crash) | manual |
| **"Try to break it" (negative and security)** | Bad data, wrong API use, compromise of data or access | `tests/security.test.ts`, `ui-tests` S12, smoke: hostile names (SQL, HTML, RTL, emoji), spreadsheet formula injection in CSV/Excel exports, header injection in emails, non-Excel/empty/garbage files, oversize file, unknown dashboard link = 404, wrong approval token, token stored only as a hash, security headers (nosniff, no framing, no Referer leak), health endpoint exposes no secret or address, secrets scan of tree and history | `npm test`, smoke |
| **"Tests are code too" / CI** | Tests run on every push and gate the build | `.github/workflows/ci.yml`: typecheck + unit + evals block the build; an end-to-end + smoke job runs after them (non-blocking so a browser hiccup cannot hide a real failure) | GitHub Actions |

## Traceability: case requirement to test
| Case requirement | Test |
|---|---|
| The Excel upload is the only trigger; a bad file tells the host and sends nothing | evals 1-5; `audit-testfiles` BAD files; Playwright S1; smoke |
| One file is one event; limits come only from the file | `intake`, `no-hardcoding` (3 files, one database), `audit-testfiles` timing |
| Invite every guest; at most 2 reminders; one clarifying email; never email a decliner or opt-out | evals 6-16; EV-01 end to end; `hostcall` (reminders never together) |
| Replies in free text are understood; unclear stays unclear; only the Reader is AI | `reader` (fake HTTP), prompt v3 checked on the real model (8/8), exploratory session, `templates` (fixed texts) |
| VIPs first, two reserved seats each; plus-ones count; partial fit; waitlist; release at close; never above capacity | `seating` (properties), `audit-testfiles` EV-02 (15 VIPs, capacity 50), `performance` |
| Host gets `[EV-xx] Final headcount` in the exact line format and a separate `[EV-xx] ESCALATION [Gxxx]` per silent VIP | `audit-testfiles`, evals |
| Host approves; caterer gets ONE email, total only, only after approval; blocked while a silent VIP is unacknowledged | `approve`, EV-01 end to end, Playwright final-demo (on the live site) |
| Every subject starts with `[EV-xx]` | `templates`, `audit-testfiles` |
| Live email only to allowed addresses | `allowlist` |

## What is NOT covered (honest)
- Real Gmail delivery and reply reading are verified by hand (owner's live test), not in CI.
- Reader evals against a second AI provider as checker (needs a second key).
- No load test beyond the budgets above; no penetration test; rate limiting is not implemented (the live app has no login by design).
- Regression: every bug found by an external run is now a test (duplicate-ID block, malformed request 500, Gemini hang, wrong-guest reply selection).
- `evals/external_uat.py` was updated on 2026-12-11 to the current markup (stable `data-testid` hooks on the Emails tab) and cancels the events it creates.

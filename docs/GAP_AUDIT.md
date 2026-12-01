# Gap audit: status per item

Demo mode only; no real email was sent during any audit or test. Updated at the end of the submission sprint.

| ID | Status | Evidence / note |
|---|---|---|
| P0.1 | done (owner decision: live default) | the server mode decides (live in production) because the professor's AI tester cannot tick Demo; one confirmation in the form (count, first three addresses); allowlist blocks other addresses; badge on every screen; verified by the Playwright live-form check (never sent) |
| P0.2 | done | zero network/live-adapter calls in demo across a full event (tests/safety.test.ts) |
| P0.3 | done | scan: 0 real addresses or keys in tree, history and bundle; test_files and real-address sheets git-ignored |
| P0.4 | done | no login anywhere (external run A1, A2) |
| P0.5 | done | cost kill switch (evals, tests/reader.test.ts) |
| P0.6 (sprint) | done | ALLOWED_RECIPIENTS allowlist: blocked, recorded, alerted; empty = send nothing (tests/allowlist.test.ts); guest emails masked on screen |
| P1.1 | done | one file = one event; flag ALLOW_MULTI_EVENT_FILE default false (tests/intake.test.ts, audit-testfiles) |
| P1.2 | done | sheet, row and column in every file error; BAD files rejected, nothing sent (tests/audit-testfiles.test.ts) |
| P1.3 | done | EV-01/02/03 timing from the file only (tests/audit-testfiles.test.ts, no-hardcoding.test.ts) |
| P1.4 | done | invite, max 2 reminders, 1 clarify, decliner never emailed (EV-01 end-to-end test, tests/engine.test.ts) |
| P1.5 | done | EV-02 15 VIPs cap 50: no VIP waitlisted, never over capacity, release at close (audit-testfiles, seating.test.ts) |
| P1.6 | done | one Final headcount, one ESCALATION per silent VIP, exact line format (audit-testfiles) |
| P1.7 | done | caterer only after approval, once, total only, blocked while escalation unacknowledged (EV-01 test, approve.test.ts) |
| P1.8 | done | thread first, then reference, then sender + [EV-xx], ambiguous to review (tests/matching.test.ts) |
| P1.9 | done | only the Reader is AI, text only; reader evals vs a second provider NOT run (needs a key) |
| P2.1 | done | owner decision: greeting page first, upload one scroll away |
| P2.2 | done | three-step indicator Upload / Check every row / Start with row errors (Playwright S10) |
| P2.3 | done | board: timeline with countdown, seat tiles, funnel, guest table, alerts, activity |
| P2.4 | partly | host can now assign or ignore an UNMATCHED reply (Host alerts card); correcting a misread reply is still not built; the guest page shows the reply and what was understood |
| P2.5 | done | mailbox filter tabs by type incl. Errors and blocked (Playwright S10) |
| P2.6 | done | simulator and Tick now, labelled test mode |
| P2.7 | done | separate report page, CSV export (no emails), Final headcount copy, caterer approval block (Playwright S10) |
| P2.8 | done | guest page with full timeline (a page, not a drawer) |
| P2.9 | done | manual close window with confirmation, demo and live (tests/hostcall.test.ts, Playwright S9) |
| P2.10 | partly | axe zero serious on all screens at desktop and phone; some states have engine tests only |
| P3.1 | done | PROJECT_CONTEXT, CHANGELOG, handoff current |
| P3.2 | done | GUARDRAILS re-run this sprint incl. allowlist, human gate, kill switches (two are weak, stated) |
| P3.3 | done | components map as built matches the case (PROJECT_CONTEXT) |
| P3.4 | partly | 37/37 deterministic evals in CI; reader evals with a second-provider checker not run |
| P3.5 | partly | llm_calls, kill switch and /admin/cost exist; COST.md not filled from real runs |
| P3.6 | done | ADRs 0001-0010 (0009 demo default, 0010 allowlist and thread matching) |
| P3.7 | not done | data-deletion job (30 days) not built; ARCHITECTURE rent/build answers not re-verified |
| P3.8 | done | local = GitHub, CI green; repo public by owner decision |
| P4.1/P4.2 | done | claims name their test; needs-the-owner list is in the README |

| TEST | done | test-type coverage per Atlassian guide (docs/TEST_STRATEGY.md), exploratory session, smoke script, grading guide |

**Totals: 29 done, 3 partly, 2 not done.**

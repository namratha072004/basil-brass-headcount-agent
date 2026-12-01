# Gap audit (Prompt 3)

Run in **Demo mode only**. Nothing was uploaded in Live mode and no real email was sent. Status: **Present** / **Weak** / **Missing**. "Verified by" names a test or a command that was run in this session; anything else says "not verified".
Pass 1 (this commit): P0.1 to P0.4, P1.1 to P1.7 and the upload-page text. Pass 2 (P1.8, P1.9, P2, P3, P4) is audited below but **not yet fixed** unless stated.

## Summary (after Pass 1)
| | Present | Weak | Missing |
|---|---|---|---|
| P0 Safety (5) | 5 | 0 | 0 |
| P1 Case correctness (9) | 7 | 1 | 1 |
| P2 Dashboard (10) | 5 | 3 | 2 |
| P3 Build requirements (8) | 3 | 4 | 1 |
| P4 Honesty (2) | 2 | 0 | 0 |

Before Pass 1 the code was: live default in production (Vercel `EMAIL_MODE=live`), `POST /api/events` sent real mail whenever the server was live, several Event rows accepted. All three were gaps.

## P0 Safety
| ID | Before | Now | Evidence | Fix |
|---|---|---|---|---|
| P0.1 Demo default; live needs switch + confirmation with count and first three addresses; badge on every screen | **Missing** (live default, no count shown, API sent real mail by default) | **Present** | `tests/safety.test.ts` (default dry_run, `liveSummary`, `liveConfirmed`); local run: default upload = `dry_run`; `live=on` without confirmation = HTTP 409 "would send 2 real emails (first: ...)"; wrong count = 409; Playwright S0b (DEMO badge, box ticked) | Demo is the default in the form and the API. Live needs `live=on` + `confirm_live=<exact count>` and the server switch `EMAIL_MODE=live`. The form shows the count and first three addresses and a LIVE/DEMO badge. Header badge on every page; event pages show the event's own badge. `src/lib/engine/liveGuard.ts`, `src/app/api/events/route.ts`, `UploadForm.tsx`, `HeaderMode.tsx` |
| P0.2 No real email in demo (test fails on any call) | **Weak** (no such test) | **Present** | `tests/safety.test.ts` "demo mode makes ZERO outbound mail or network calls": `fetch` stubbed to throw, live adapter stubbed to throw, full event incl. approval; 0 non-dry-run outbox rows | test added |
| P0.3 No secrets in repo, bundle, logs | Present (unchecked) | **Present** | Scanned in this session: 0 hits for Google/Gemini/Neon/GitHub key patterns in `git log -p --all`, in tracked files and in `.next/static`; only `.env.example` is tracked; no `NEXT_PUBLIC_` use; no log line prints env or tokens. Not verified: Vercel build logs | none needed |
| P0.4 No login / sign-up | Present | **Present** | external run A1, A2 (no sign-in wording, HTTP 200 without login) | none |
| P0.5 Cost kill switch | Present | **Present** | evals (kill-switch cases) in `evals/cases.ts`; `tests/reader.test.ts` | none |

## P1 Case correctness
| ID | Before | Now | Evidence | Fix |
|---|---|---|---|---|
| P1.1 One file = one event, flag `ALLOW_MULTI_EVENT_FILE` default false | **Missing** (several rows accepted by default) | **Present** | `tests/intake.test.ts` (default rejects with "exactly one (one event per file)"; flag on: isolation), `tests/settings.test.ts` (two events, own invites/subjects, flag on), `test_files/BAD_two_events_in_one_file.xlsx` rejected (`tests/audit-testfiles.test.ts`), Playwright S0b | flag added in `src/lib/config.ts`; upload text and sample lists follow the flag. **Decision A1: default OFF per the case and your Prompt 3. This reverses the multi-event support you asked for earlier in the chat; set `ALLOW_MULTI_EVENT_FILE=true` in Vercel to turn it back on.** |
| P1.2 Validation with sheet, row, column | **Weak** (no column on guest errors, no row on Event errors) | **Present** | `tests/intake.test.ts` (column and row text), `tests/audit-testfiles.test.ts` (BAD_EV-04: "G005 (row 6): email is missing. (column email)", duplicate guest_id) | messages now say sheet, row, column |
| P1.3 Timing only from the file; three files | Present | **Present** | `tests/audit-testfiles.test.ts` with your EV-01 (15/45), EV-02 (20/60), EV-03 (5/10): reminders at 15,30 / 20,40 / 5 only; close at the file's window; every subject carries its own `[EV-xx]`. Also `tests/no-hardcoding.test.ts` | none |
| P1.4 Invite, max two reminders, one clarify, never a decliner | Present | **Present** | `tests/engine.test.ts` (evals 6 to 16), `tests/hostcall.test.ts` (reminders never together, a full gap apart) | none |
| P1.5 Seating (15 VIPs, cap 50) | Present | **Present** | `tests/audit-testfiles.test.ts` EV-02: 14 VIPs with a plus-one, 30 others; seats <= 50, no VIP waitlisted, silent VIP's seats released at close; `tests/seating.test.ts` property tests | none |
| P1.6 One Final headcount + ESCALATION per silent VIP | Present | **Present** | same EV-02 test: exactly 1 `final_headcount`, 1 `[EV-02] ESCALATION [G...]`, total equals seats given | none |
| P1.7 Caterer only after approval, once, total only, escalation gate | Present | **Present** | `tests/approve.test.ts` (evals 17, 28 to 30, hold), `tests/hostcall.test.ts` (dashboard Approve) | none |
| P1.8 Reply matching by thread / Message-ID first | **Weak** | Weak (not fixed in Pass 1) | matching is by `ref xxxxx` in the subject, then sender + `[EV-xx]`, ambiguous to review on every candidate (`tests/engine.test.ts`); the Gmail thread id / In-Reply-To is not used | Pass 2 |
| P1.9 Only the Reader is AI; reply text only | Present | **Present** (reader evals vs a second provider: not run, see P3.4) | `tests/reader.test.ts`, `tests/templates.test.ts` (fixed templates), reader receives text only | none |

## P2 Dashboard (Pass 2, not fixed yet)
| ID | Status | Evidence / gap |
|---|---|---|
| P2.1 App shell, first screen is the upload | **Present (owner decision)** | Events list page, badge, "New event" exist. The first screen is a greeting page with the upload one scroll away, because you asked for that earlier. Prompt 3 says upload first. **Owner decision: keep the greeting page first, upload one scroll away.** |
| P2.2 Three visible steps | **Weak** | exact row errors and "Nothing was sent" exist (Playwright S1); no three-step indicator |
| P2.3 Event board | **Present** | Playwright S2: timeline with countdown from the file's gap and window, seat tiles, funnel, guest table, host alerts, activity |
| P2.4 Latest replies with "Understood as" + host Fix | **Missing** | the guest page shows the reply and what was understood; there is no Fix action |
| P2.5 Mailbox filter tabs | **Missing** | list of all emails with kind chips; no filter tabs |
| P2.6 Simulator and Tick-now | **Present** | Playwright S5 |
| P2.7 Report page | **Weak** | headcount, tiles, dietary counts, guest table, CSV export and the final list exist; no separate report page, no copy of the exact email |
| P2.8 Guest drawer | **Weak** | a guest page with the full timeline, not a drawer |
| P2.9 Manual close window | **Present** | built at the owner's request, for real events too (cancellation, plan changes), with a confirmation tick: `closeWindowNow` in `src/lib/engine/host.ts`; `tests/hostcall.test.ts` (reads waiting replies, one Final headcount, escalation, timers stopped, audit row, cannot run twice, caterer still needs approval); Playwright S9. Logged as an addition outside the case. |
| P2.10 States, desktop and phone, axe | **Weak** | axe: zero serious on 8 screens at both widths (Playwright); several states (all waitlisted, reply after close) have engine tests but no designed screen check |

## P3 Build requirements (Pass 2)
| ID | Status | Note |
|---|---|---|
| P3.1 PROJECT_CONTEXT and CHANGELOG current | **Present** | updated in this pass |
| P3.2 GUARDRAILS table re-run | **Weak** | not re-run since the host-decision, approve-button and demo-default changes |
| P3.3 Components map matches | **Present** | no structural change; map in the parent folder unchanged |
| P3.4 Evals | **Weak** | 37/37 deterministic pass in CI; the Reader cases against a second-provider checker were not run (needs a second key) |
| P3.5 Cost module | **Weak** | `llm_calls`, kill switch and `/admin/cost` exist (page is unlinked from the header on your request); `docs/COST.md` is not filled from real runs |
| P3.6 ADRs | **Weak** | 0001 to 0008 exist; 0009 (this pass) covers demo default, live confirmation, one-event flag. Missing: reply matching by thread, caterer override |
| P3.7 Rent/own, build/buy, data deletion | **Missing** | not verified in `docs/ARCHITECTURE.md`; no 30-day deletion job |
| P3.8 GitHub sync | **Present** | local = remote, CI green. **Owner decision: the repo stays public.** |

## P4 Honesty
P4.1: every "Present" above names the test or command run in this session. P4.2: see "needs the owner" in the final report.

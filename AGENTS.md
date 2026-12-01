# Basil & Brass RSVP-to-Headcount Agent

## READ THIS FIRST (every session, every Claude account)
Before touching anything, read docs/PROJECT_CONTEXT.md and the whole CHANGELOG.md. Whenever you make a change you MUST update both in the same commit: a CHANGELOG.md entry (what, why, how) and docs/PROJECT_CONTEXT.md including the Session handoff block. A change is not finished until it is pushed to GitHub.

## What this is
Basil & Brass Events (Pune) runs about 15 client dinners and offsites a month, 40 to 120 guests each. Today an executive emails the guest list, chases non-repliers and keeps a spreadsheet tally. Guests reply in free text ("will bring my wife", "maybe, let me check"). The final headcount is wrong in about 1 event in 3 and the caterer over-orders: Rs 40,000 to Rs 60,000 each time, about 5 events and about Rs 2 to 3 lakh a month (derived from the case, not a measured ledger).

This is an AGENT (it sends email and acts over time). The event host uploads ONE Excel file (sheets "Guests" and "Event"). That upload is the only trigger. After it, the system invites every guest, chases non-repliers, reads free-text replies, allocates seats within venue capacity (VIPs first), and when the RSVP window closes emails the host `[EV-xx] Final headcount` (plus `[EV-xx] ESCALATION [Gxxx]` for any silent VIP). The host checks a dashboard and approves; only then does the caterer get ONE email with the total headcount only.

Outcome metric: Rs per month lost to caterer over-ordering, and headcount error per event (reported total vs actual attendance). Baseline: about 1 in 3 events wrong. Named owner: the event host (a named person is not in the case).

Built for the Mesa School of Business "AI with Mihirr Sose" Term 2 Mid-term. The original brief is in the parent folder (MESA_T2_Mid-term_Build_BasilBrassEvents.pdf); the build contract is the prompt BasilBrass_Claude_Code_Prompt_1.md. Where the prompt and the case differ, the prompt wins and the conflict is logged in docs/PROJECT_CONTEXT.md.

## Build and run
- Install: `npm ci`
- Dev server: `npm run dev` (http://localhost:3000). With `DATABASE_URL` empty, the app uses an on-disk PGlite (real Postgres in WASM) in `.data/`. No account needed.
- Tests: `npm test` (unit tests, vitest). Typecheck: `npm run typecheck`.
- Deterministic evals (run in CI): `npm run evals`. Reply Reader evals need keys: `npm run evals:llm`.
- Default email mode is `dry_run` (emails land in the Mailbox view, guest replies are typed into the Simulate form). `live` (Gmail API) stays disabled until keys exist.

## Architecture (the map in words)
One trigger: the host uploads the Excel file.
1. Excel Intake (code) reads both sheets and validates. A bad file: the host is told, NOTHING goes to any guest.
2. Event State (Postgres) holds capacity, gap, window; per guest: reply_status, plus_ones, diet per person, reminders_sent, clarify_sent, vip, reply_time, seat_status, seats_given.
3. Guests reply by email in their own words. The inbox (Gmail in live mode, the Simulate form in dry_run) passes each reply on.
4. Timer & Router (code, no AI): timers are stored as due_at rows and processed by an idempotent `/api/tick` (reminder after the gap, max 2; window close). It matches a reply to a guest (sender address plus the `[EV-xx]` subject prefix) and skips declined and opted-out guests.
5. Reply Reader (LLM, the ONLY AI step): reads the reply text only (never names or emails) and returns strict JSON: coming / declined / unclear / opted_out, plus_ones, per-person diet, allergy text.
6. Seat Allocator (code, no AI): two seats reserved per VIP, then first-replied first-served within capacity, extra plus-ones waitlisted, unused reserved seats released to the waitlist at window close, builds the final tally.
7. Email Sender (code, fixed templates in one file): invite, reminders, clarify, waitlist, seat-confirmed, moved-up, host emails. Every subject starts with `[EV-xx]`. Never to a decliner or opt-out. An LLM NEVER writes an email.
8. Review Gate (human, the host): gets Final headcount and any ESCALATION, sees the dashboard, ticks an acknowledgement if a VIP escalation is open, approves or holds.
9. Caterer: gets one email, total headcount only, only after approval, only once.
Framework: none (single flow, deterministic orchestration). Do NOT add LangGraph or CrewAI (see docs/decisions/0001).

## Guardrails that must stay true
(Full audit: docs/GUARDRAILS.md.)
- Fail loudly, never silently. No answer beats a wrong answer. Unclear stays unclear (never guess attendance, plus-ones, diet or allergy).
- Nothing goes to any guest when the file is invalid.
- Never email a guest who declined or opted out. Never email the caterer without host approval, and only once.
- Only the Reply Reader uses an LLM; it receives reply text only. Guest names and emails live in `guest_contacts`, apart from everything else.
- Every send is idempotent through a unique key (event, guest, email type, sequence). A retry or double tick must never email anyone twice.
- Every loop is capped (reminders 2, clarify 1, LLM retries 3). Resume from the failed step, never from the start.
- Venue capacity is never exceeded (guests and plus-ones together).
- Cost kill switch stops AI calls, routes replies to "needs host review" and tells the host.
- No secrets in the repo. `.env` is git-ignored. Test and production data are separate databases.
- Early kill switches: host corrects more than 50% of lines in a final list; any email to a decliner/opt-out; any caterer email without approval. Lagging: monthly over-order losses above the Rs 2 to 3 lakh baseline. Action: halt, root-cause analysis, fix, redeploy.

## Working rules
- Read docs/PROJECT_CONTEXT.md and the whole CHANGELOG.md before any change.
- After every change update CHANGELOG.md, docs/PROJECT_CONTEXT.md, docs/GUARDRAILS.md if a guardrail moved, and add an ADR in docs/decisions/ if a decision was made.
- Never commit `.env` or keys. Keep `.env.example` current (names only).
- Commit with a clear message (what, why, how) and push to GitHub every time. Before every push, check `git diff --cached` for keys, tokens and personal data.
- Never claim an action was done that was not done. Never claim something works unless you ran it. Say what you could not verify.
- Fail loudly, never silently.
- Open decisions O1 to O17 are implemented as the conservative behaviour behind ONE config constant or a `// DECISION PENDING O<n>` comment; each is a one-line change. Do not guess silently; do not remove the markers.
- Prompts live in `prompts/`, versioned; log every prompt change in CHANGELOG.md next to its eval result.
- If a case rule and one of the owner's decisions (D1 to D10) conflict, follow the decision, log the conflict in docs/PROJECT_CONTEXT.md and tell the owner.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

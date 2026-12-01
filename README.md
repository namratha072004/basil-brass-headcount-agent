# Basil & Brass RSVP-to-Headcount Agent

An agent for the Mesa "AI with Mihirr Sose" Term 2 Mid-term. An events host uploads one Excel file (guests + event). The agent emails every guest, chases the ones who have not replied (max 2 reminders), reads free-text replies ("will bring my wife", "maybe, let me check"), seats people within the venue capacity (VIPs first), and when the RSVP window closes emails the host a **Final headcount** (one line per guest, a total including plus-ones, and a dietary count) plus an **ESCALATION** for any silent VIP. The host checks a dashboard and approves; only then does the caterer get ONE email with the total number.

Why: wrong headcounts cost the agency Rs 40,000 to Rs 60,000 about 1 event in 3 (about Rs 2 to 3 lakh a month, derived from the case).

Status: see docs/PROJECT_CONTEXT.md (what is built and what is not).

Live (dry_run mode): https://basil-brass-headcount-agent.vercel.app (no login). Until a Gemini key is added in Vercel, guest replies cannot be read by the AI and go to the host's "needs review" list.

## Run locally
```bash
npm ci
cp .env.example .env     # optional; with no DATABASE_URL the app uses a local PGlite database in .data/
npm run dev              # http://localhost:3000
```
Default mode is `dry_run`: nothing leaves your machine.

## Live mode (real Gmail), owner only
The default for everyone is the safe demo (dry_run: nothing is sent). The upload form has an "Owner only: send REAL emails" section: tick it and type the live code (env `LIVE_UPLOAD_CODE`) to run one event for real through Gmail. Without the code the server refuses (403), so strangers cannot make the owner's Gmail send mail. Use your own addresses when testing.

## Two ways to upload (for people and for automated testers)
1. The upload page (`/`): a labelled file input (`id="event-file"`, `data-testid="event-file"`), a normal submit button, no CAPTCHA, no login, no drag-only control.
2. HTTP: `POST /api/events` with `multipart/form-data`, the Excel file in the field `file` (optional `demo=on` for no real email). Valid file: HTTP 200 `{ "event_id": "...", "event_url": "https://.../e/<token>", "status": "started", "problems": [] }` (the upload itself starts the event). Rejected file: HTTP 422 `{ "status": "rejected", "problems": [every problem], "event_url": null }` and nothing is sent to any guest.
Example: `curl -F file=@samples/valid_02_dinner_10_guests_2_vips_tight_capacity.xlsx -F demo=on https://<app>/api/events`
Every upload creates a NEW event with its own link; nothing is shared with earlier events. Everything about an event (name, ID, capacity, host, gap, window, guests, VIPs, caterer) comes from the file.

## Use the dashboard (dry_run)
1. Open the home page and upload `samples/BasilBrass_Input_Template.xlsx` (or your own file: sheets "Guests" and "Event").
2. You land on the event page (an unguessable URL, no login). The **Mailbox** tab shows every email the system would send.
3. **Simulate guest reply**: pick a guest and type their reply.
4. **Tick now**: runs due timers; you can also advance the virtual clock so you can see reminders and the window close without waiting.
5. At window close the host emails appear in the Mailbox. Open the approval link inside `[EV-xx] Final headcount`, read the numbers, tick the escalation acknowledgement if shown, and Approve. The caterer email appears in the Mailbox, once.

The dry_run extras (Mailbox, Simulate reply, Tick now) are test aids and are NOT part of the case.

## Run the checks
```bash
npm test            # unit tests
npm run typecheck
npm run evals       # deterministic evals (these run in CI)
npm run evals:llm   # Reply Reader evals: need GEMINI_API_KEY and a second-provider key
```

## Mid-term submission checks (Mihir, 28 Nov)
- [ ] The submitted link opens with no login, sign-up or dummy login.
- [ ] The template Excel uploads without error.
- [ ] Cases designed to pass pass; cases designed to fail fail (evals report card).
- [ ] A short demo video (about a minute, end to end, no voiceover needed) that opens without login.
- [ ] GitHub repo link and Vercel link both work and are submitted on time (brief said 30 Nov 11:30 pm IST; confirm any extension with the program team).
- [ ] Components map matches what was built (docs/PROJECT_CONTEXT.md).

## Manual steps only the owner can do
See docs/PROJECT_CONTEXT.md "Manual steps" and docs/DEPLOYMENT.md: make the GitHub repo visible to graders (it is PRIVATE now), (Neon database and Vercel project are already created) set up the per-minute pinger on cron-job.org, add the Gemini key (and the checker key), and for real email only: Gmail OAuth.

## Where things are
AGENTS.md (rules for any coding session), CHANGELOG.md, docs/ (PROJECT_CONTEXT, ARCHITECTURE, GUARDRAILS, DEPLOYMENT, RUNBOOK, COST, decisions/), prompts/ (versioned LLM prompts), evals/ (eval table and harness), samples/.

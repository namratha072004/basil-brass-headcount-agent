# Basil & Brass RSVP-to-Headcount Agent

Basil & Brass Events (Pune) runs client dinners and offsites of 40 to 120 guests. Today an executive emails the guest list, chases people and keeps a spreadsheet tally, and the caterer's headcount is wrong in about 1 event in 3 (Rs 40,000 to Rs 60,000 over-ordered each time).

This is an **agent**. The host uploads ONE Excel file (sheets `Guests` and `Event`; one file is one event). That upload is the only trigger. The agent then invites every guest, sends at most two reminders to people who stay quiet, asks one clarifying question when a reply is unclear, reads replies written in plain words, fills the seats (two reserved per VIP, then first come first served, waitlist for the rest), and when the RSVP window closes emails the host `[EV-xx] Final headcount` (plus `[EV-xx] ESCALATION [Gxxx]` for any silent VIP). The host approves on the dashboard; only then does the caterer get ONE email with the total headcount only.

Live app: https://basil-brass-headcount-agent.vercel.app (no login). Repo: https://github.com/namratha072004/basil-brass-headcount-agent (public).

## Only the Reply Reader is AI
Timers, reminders, suppression, matching, seat allocation, the tally and every email text are code and fixed templates (`src/lib/templates.ts`). The Reply Reader (Gemini) reads only the text of a guest's reply and returns strict JSON; it never sees a name or an email address and it never writes an email. "Unclear" is a valid answer.

## Modes: DEMO is the default
- **Demo (default):** nothing is ever sent. Emails are written to the Emails tab, guest replies are typed into the Simulate form, "Tick now" and "Jump to next timer" move time forward.
- **Live (real Gmail):** needs all of: server `EMAIL_MODE=live`, Gmail keys, an `ALLOWED_RECIPIENTS` list, Demo mode unticked on the upload page, and a confirmation that shows how many real emails go out and to whom. A send to an address that is not on `ALLOWED_RECIPIENTS` is **BLOCKED** (recorded in the outbox, shown in the Emails tab, alerted to the host). An empty list sends nothing.

## Run locally
```
npm ci
npm run dev          # http://localhost:3000, demo mode, on-disk PGlite database (no account needed)
```
`.env.example` lists every variable name (never values). With `DATABASE_URL` empty the app uses a local PGlite database in `.data/`. Without `GEMINI_API_KEY` set `READER_PROVIDER=mock` (keyword rules, testing only).

## Use the app
1. **Greeting page**, then **How it works**, then **Upload your guest list**. Three steps are shown: Upload, Check every row, Start. A bad file lists every problem with sheet, row and column and sends nothing to anyone. Test spreadsheets (valid and invalid) are on the page.
2. **Event workspace** (left sidebar): **Guests & headcount** (headcount, confirmed VIPs and guests, waitlist, timeline, all guests, final list, close out and approval), **Host alerts** (silent VIPs, a VIP asking for extra guests with Allow / Keep buttons, replies that need a decision), **Emails** (every email, filter tabs by type), **Settings** (change capacity, reminder gap and window while the window is open; close the window now; cancel the event).
3. **Report page** (sidebar link): big headcount, seated / not coming / waitlisted / never replied, dietary counts, VIPs who never replied, waitlist, every guest with a one-line reason, CSV export, a copy of the Final headcount email, the caterer approval block.
4. **Approve**: press Approve, tick the acknowledgement if a VIP is silent, type the caterer address, confirm. The caterer gets one email; a second click sends nothing.

Automated upload: `POST /api/events` (multipart field `file`) returns `{event_id, event_url, status: "started"|"rejected", problems}`, HTTP 422 on a bad file. Demo by default; real email needs `live=on` plus `confirm_live=<exact number of emails>`.

## Run the checks
```
npm test                 # unit and scenario tests (PGlite, no network)
npm run evals            # the 37-case deterministic table, prints the report card
npm run evals:llm        # Reply Reader cases (needs keys)
npx playwright test      # screens at desktop and phone width + axe (needs a running app: UI_BASE_URL)
python3 evals/external_uat.py   # outside-tester run against the deployed site, demo mode only
```
CI runs typecheck, tests and evals on every push.

## Manual steps only the owner can do
- In Vercel set `ALLOWED_RECIPIENTS` (comma-separated addresses or `@domain`) before any live test; keep `EMAIL_MODE=live` only if live email is wanted, otherwise `dry_run`.
- Keep the repository public so the graders can open it (Settings > General > Danger zone > visibility).
- Gmail OAuth keys and the Gemini key live only in Vercel env; never commit them.
- Record the one-minute demo video; delete the paused Supabase project in its dashboard.
- Optional: set `ALLOW_MULTI_EVENT_FILE=true` to accept several events in one file (default off: one file is one event).

## Where things are
`src/lib/engine` (tick, replies, seats, close, approve, upload), `src/lib/logic` (pure seat allocator, tally, reasons), `src/lib/intake` (validation), `src/lib/email` (adapters, allowlist), `src/lib/reader` (the only AI), `src/app` (screens and routes), `evals/`, `tests/`, `docs/` (PROJECT_CONTEXT, GUARDRAILS, GAP_AUDIT, ARCHITECTURE, COST, RUNBOOK, DEPLOYMENT, decisions/), `prompts/` (versioned Reply Reader prompt), `samples/` (test spreadsheets).

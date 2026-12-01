# Architecture, rent vs own, build vs buy

Written for a reader who has never seen the project (and for the viva: why each decision was made).

## 1. What it is, in one picture of words
An AGENT: it sends email and acts over time. One trigger (host uploads Excel). A deterministic pipeline plus a timer; the only AI step is reading a guest's free-text reply. See AGENTS.md for the component-by-component map and docs/decisions/ for the reasons.

## 2. Data flow (every external touchpoint, with a maintenance owner)
1. **Upload**: host uploads the Excel file to the Next.js app on Vercel (SheetJS parses it in the server). Touchpoint: Vercel. Owner: project owner.
2. **Database**: the app validates, then stores event, guests (no personal data), guest_contacts (name and email only, separate table), scheduled_actions, outbox in Supabase Postgres. Touchpoint: Supabase. Owner: project owner (watch free-tier pausing).
3. **Email out**: the Email Sender queues invite emails; the adapter sends them (dry_run: only stored in the outbox; live: Gmail API via OAuth). Touchpoint: Gmail API (live only). Owner: project owner (OAuth expiry, quota).
4. **Replies in**: guest replies arrive by email (live: the tick reads the inbox; dry_run: typed into the Simulate form) and are stored in inbound_replies.
5. **LLM**: the Reply Reader sends ONLY the cleaned reply text (no names, no emails, no event details beyond the question context) to Gemini and gets strict JSON back. Touchpoint: Google Gemini API. Owner: project owner (model deprecation, evals, cost changes).
6. **Database again**: the parsed result is stored on the guest state; the Seat Allocator (code) recomputes seats; llm_calls records tokens and cost.
7. **Email and dashboard**: guest notices (waitlist, seat-confirmed, moved-up) go through the Email Sender; at window close the host gets `[EV-xx] Final headcount` and any `[EV-xx] ESCALATION [Gxxx]`; the dashboard shows everything.
8. **Caterer email**: only after the host approves (single-use link) the system sends ONE email, total headcount only.

| Touchpoint | Why it is needed | Fallback | Maintenance owner and what they watch |
|---|---|---|---|
| Vercel (hosting) | Runs the app 24/7, free | Redeploy elsewhere; app is plain Next.js | Project owner: limits, deploy status |
| Supabase Postgres | Durable state, timers as due_at rows | Any Postgres (pg driver, plain SQL) | Project owner: pausing, storage |
| pg_cron + pg_net (Supabase) | Minute-level ticks (Vercel Hobby cannot) | Any external per-minute pinger (cron-job.org, GitHub Actions is not minute-accurate) | Project owner: cron job health |
| Gemini Flash-Lite | Reads free-text replies | Escalate to a stronger Gemini model by env change; if the API fails, replies go to host review | Project owner: model deprecation notices, evals after any change, price changes (Gemini prices change on 1 Jan 2027 for some models) |
| Gmail API (live) | Sends and reads real mail | dry_run mode | Project owner: OAuth token, quota |
| Second-provider LLM (evals only) | Maker-checker for Reply Reader evals | none needed at runtime | Project owner |

## 3. Rent vs own (Mihir's four questions)
1. **Can the data leave?** Guest names and emails are personal data but not fintech or health data; renting is fine. Mitigation anyway: the LLM gets only the reply text, never names or emails (they live in a separate table), and guest personal data is to be deleted within 30 days of use (DPDP rule as taught). Allergy mentions are health-adjacent: they are stored without the guest's name in the reader call.
2. **Is a small fine-tuned model good enough?** Not applicable now: there are no labelled replies to fine-tune on. Rent Gemini Flash-Lite (cheapest model first); escalate to a stronger model only if evals fail.
3. **Cost at this volume?** About 15 events a month, up to 120 guests, roughly 1 to 3 replies per guest: a few thousand LLM calls a month at most. Owning a GPU (about Rs 30,000 to 60,000 a month) only pays beyond about 10,000 runs a month. Rent.
4. **Who maintains it?** The agency has no IT team. Rent.

## 4. Build vs buy (four questions per component)
Questions: is it the core value, who monitors it, what if it fails, what are the switching costs. Cost is the tiebreaker, applied last; the opportunity cost of the student's time counts.

| Component | Core value? | Who monitors | If it fails | Switching cost | Decision |
|---|---|---|---|---|---|
| Reply interpretation (prompt, schema, review rules) | YES (accuracy decides the headcount) | Project owner + host review queue | Reply goes to host review, never auto-decided | n/a (ours) | BUILD |
| Seating rules (VIP reserve, reply order, waitlist, release) | YES | Unit tests + evals | Capacity breach is prevented by design; tests catch it | n/a | BUILD |
| Final tally and host emails | YES | Evals; host reads it | Host sees wrong line and corrects (early kill switch counts corrections) | n/a | BUILD |
| Email delivery | No | Provider dashboards / Gmail quota | Outbox keeps queued mails; retry capped | Low: one adapter interface | BUY (Gmail API now; a provider such as Resend/SES later) |
| Database and hosting | No | Vercel/Supabase dashboards | Redeploy; plain SQL | Low (standard Postgres) | BUY (managed) |
| LLM gateway (Portkey) | No | Vendor | Direct Gemini call keeps working | Low | BUY LATER (at production readiness, not in this build) |
| Observability (LangFuse) | No | Vendor | audit_log + llm_calls cover V1 | Low | BUY LATER |
| Excel parsing | No | n/a | File blocked loudly | Low | Library (SheetJS) |

Cost tiebreaker: building the three core pieces costs the student's time but they ARE the product; everything else is managed free-tier. Crossover to owning infrastructure is not in sight at 15 events a month.

## 5. Where the human gate sits
Between the Final headcount and the caterer (docs/decisions/0006): the host reads the dashboard, acknowledges any open VIP escalation, approves via a single-use link. Hold is available.

## 6. Interfaces worth knowing
- `EmailAdapter` (dry_run, live): one `send(message)`; the idempotency key is enforced before the adapter.
- `Reader` (gemini, mock for tests): `read(replyText) -> ParsedReply`.
- `Sql` (pg, pglite): `query(text, params)`; plain SQL only.
- Tools (src/lib/tools.ts): send_guest_email, read_reply, allocate_seats, build_final_tally, escalate_vip, send_caterer_headcount; each with a four-part description (what, when, when NOT, expected output).

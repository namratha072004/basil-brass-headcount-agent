# 0006. Where the human gate sits: between the Final headcount and the caterer
Status: accepted
Date: 2026-12-01

## Context
Check 07 (Judgment Protected): the owner wants the headcount to go straight to the caterer so nobody checks it. A wrong count costs Rs 40,000 to 60,000. The case says a VIP who has not replied is "the host's call".

## Decision
The host receives `[EV-xx] Final headcount` (and any `[EV-xx] ESCALATION [Gxxx]`) at window close, reads the dashboard (every line links to the reply text and what was understood), and approves through a single-use link (random token, stored hashed). While a VIP escalation is open the page shows a warning and requires an acknowledgement tick. A Hold button keeps the number from going out. No select-all approve; one event, one explicit click.

## Consequences
The caterer is never contacted without a human decision (a hard guardrail with a critical eval). Slower than fully automatic by the time the host takes to click. The approval link is a bearer token: whoever holds the email can approve (accepted for V1 because no login is allowed; revisit with login at 5+ users).

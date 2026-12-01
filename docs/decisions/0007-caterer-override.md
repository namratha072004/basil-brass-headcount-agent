# 0007. Caterer override of case rule 9 (number only, after host approval)
Status: accepted (owner decision D9)
Date: 2026-12-01

## Context
Case rule 9: "The system talks to guests and the host only. It never contacts the caterer." The owner's decision D9 overrides it for one email: after the host approves, the system sends the caterer ONE email whose subject starts with the event ID and which contains ONLY the total headcount (no names, no dietary detail).

## Decision
Build D9. Conflict logged as known in docs/PROJECT_CONTEXT.md and docs/GUARDRAILS.md. Caterer address: optional `caterer_email` column in the Event sheet, otherwise typed by the host at approval (open decision O1). Idempotency key (event, caterer, 1) makes a double click send once.

## Consequences
Removes the manual last step the owner wanted removed, while keeping the human in front of it. Risk: wrong address typed by the host; mitigated by showing it on the approve page before the click. Dietary detail is deliberately not sent (the caterer's menu split stays a host action in V1).

# 0004. Email adapter with dry_run as the default
Status: accepted
Date: 2026-12-01

## Context
The Mid-term is evaluated by an AI/grader with no real mailboxes; real email must not go out by accident; Resend's free tier (100 emails a day) is too small (one 120-guest event can need up to about 5 emails per guest). Mihir: use OAuth when an agent needs write access to Gmail.

## Decision
`EmailAdapter` interface with two implementations. `dry_run` (DEFAULT): emails are only written to the outbox and shown in a Mailbox view; guest replies are typed into a "Simulate guest reply" form; "Tick now" advances timers. This is a test aid and is NOT part of the case (marked as such in the UI). `live`: sends and reads mail through the Gmail API with OAuth; disabled until keys are added (EMAIL_MODE=live plus GMAIL_* variables). Every outbox row carries a `dry_run` flag, and live refuses to start if keys are missing (fail loudly).

## Consequences
Graders can run a full event with no email account. Risk: dry_run hides real-world delivery problems; mitigated by the adapter boundary (idempotency and suppression are enforced before the adapter, so both modes behave the same). Gmail: messages.send costs 100 quota units and the per-user limit is 6,000 units a minute (about 60 sends a minute); Workspace accounts have a 2,000 messages a day limit; OAuth scopes and refresh-token expiry to be verified before enabling live.

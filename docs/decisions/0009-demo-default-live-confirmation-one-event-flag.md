# 0009: Demo is the default, live needs a confirmation, one file is one event

Status: accepted (Prompt 3 gap audit).

- **Demo default.** The upload form and `POST /api/events` run in demo mode (no real email) unless `live=on` is sent. `EMAIL_MODE=live` on the server now only means "live is allowed here"; it no longer decides the default.
- **Live confirmation (A3).** Live needs the switch, the server allowance and `confirm_live=<exact number of emails>`. Without it the API answers 409 and says how many real emails would go out and to which first three addresses; the form shows the same and asks for a tick. Applies to automated callers too.
- **One event per file (A1).** The case says the Event sheet has one row. More rows are rejected unless `ALLOW_MULTI_EVENT_FILE=true`, in which case each row is a fully isolated event and the Guests sheet needs an `event_id` column.
- **Why.** A wrong default can email real people; the case is explicit about one event; both are one-line switches if the owner decides otherwise.
- **Revert.** Remove the `live` check in the route; set the env flag.

## Owner decisions after the audit
- **Several events** means several uploads, one file per event; each upload is a new, independent event (already how it works). Several events inside one file stay off.
- **A2 reversed: manual close is built**, for real events as well as demo, with a confirmation, because events get cancelled and hosts change plans. Outside the case; logged.
- Greeting page stays first; the repository stays public.

## Reversed by the owner (final): live is the default, not demo
The professor will test the live URL with an automated agent that cannot tick a Demo checkbox, so the server's mode decides (`EMAIL_MODE=live` in production). The one confirmation stays in the upload form (count and first three addresses). The API no longer needs `confirm_live` (audit A3 reversed). The recipient allowlist (ADR 0010) is the safety net. Demo remains available (`Demo mode` box, `demo=on`).

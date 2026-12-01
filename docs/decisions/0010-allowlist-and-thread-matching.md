# 0010: Recipient allowlist in live mode; match replies by Gmail thread first

Status: accepted (submission sprint).

- **Allowlist.** In live mode a real send goes only to an address on `ALLOWED_RECIPIENTS` (env var; exact addresses or `@domain`). Anything else is stored as status `blocked` with the reason, audited, shown as BLOCKED in the Emails tab and raised once per event as a host alert. An empty or missing list sends nothing. Why: the app is public and live email is an outward-facing action that cannot be recalled; a typo in a guest file must never reach a stranger. Revert: remove the check in `flushOutbox`.
- **Thread matching.** Gmail's `threadId` is stored on every outbound mail and on every inbound reply. A reply is matched first to the guest whose invitation or reminder started that thread (works when the guest answers from another address), then by the reference code in the subject, then by sender plus `[EV-xx]`; several candidates go to host review. Why: sender address alone is wrong for assistants, aliases and forwards. Limit: Gmail's `In-Reply-To` is stored but not used for matching (it holds an RFC Message-ID, which we do not keep).

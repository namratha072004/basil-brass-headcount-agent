# Grading guide (10 minutes, no login)

Live app: https://basil-brass-headcount-agent.vercel.app. Repo: https://github.com/namratha072004/basil-brass-headcount-agent. No account, password or sign-up exists anywhere.

## 1. See the flow (3 minutes)
1. Open the live link. Greeting page, then "How it works", then **Upload your guest list**. Download a file from "Test spreadsheets" (e.g. `valid_02_dinner_10_guests_2_vips_tight_capacity.xlsx`).
2. Tick **Demo mode** (nothing is emailed) and upload. You land in the event workspace: **Guests & headcount**, **Host alerts**, **Emails**, **Settings**, plus the **Report page**.
3. In **Emails**, use "Simulate guest reply" to type a reply in your own words (e.g. "yes, bringing my wife, both Jain, she is allergic to peanuts"). Watch the seat confirmation email appear and the headcount change.
4. On the board press **Jump to next timer** until the window closes. Check the **Final headcount** email (lines exactly `G001 | ATTENDING | 2`), the **ESCALATION** email for any silent VIP, and the **Report page**.
5. Press **Approve and send to caterer**, tick the acknowledgement if a VIP was silent, type any caterer address, confirm. ONE email with the total only is created; pressing again sends nothing.

Without Demo mode the app is in **live** mode: real Gmail, but only to addresses on the owner's allowed list; any other address is shown as BLOCKED. The upload form shows how many real emails would go out and asks for one confirmation first.

## 2. Try to break it (3 minutes)
Upload the `invalid_*` files: each is rejected with sheet, row and column, and "Nothing was sent to any guest". Try a two-event file (rejected: one file is one event), a non-Excel file, a name like `<img src=x onerror=alert(1)>`.

## 3. Evidence (4 minutes)
| Where | What |
|---|---|
| `docs/TEST_STRATEGY.md` | every test type from Atlassian's guide mapped to real tests, and the case-requirement traceability table |
| `docs/EXPLORATORY_TESTING.md` | the manual session, with findings and fixes |
| `docs/GAP_AUDIT.md`, `docs/GUARDRAILS.md` | what is done and not done, and each guardrail with where it is enforced |
| `docs/TEST_REPORT.md` | the outside-tester run against the deployed site |
| `evals/cases.ts` | the 37-case functional table (`npm run evals`) |
| GitHub Actions | CI on every push (unit + evals block the build; end-to-end and smoke run after) |
| `CHANGELOG.md`, `docs/PROJECT_CONTEXT.md`, `docs/decisions/` | every change with what, why and how, and the decisions (ADRs) |

## Known limits (stated, not hidden)
Real Gmail delivery is tested by hand, not in CI. The host Fix button for a misread reply is not built (the host can see the reply and decide). Reader evals against a second AI provider were not run (needs a second key). No login means the private event link is the only key to an event.

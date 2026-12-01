# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: screens.pw.ts >> screens >> close the window; S3 alerts, S4 close out, approve gate
- Location: ui-tests/screens.pw.ts:56:3

# Error details

```
Test timeout of 120000ms exceeded.
```

```
Error: locator.click: Test timeout of 120000ms exceeded.
Call log:
  - waiting for getByRole('button', { name: 'Jump to next timer' })
    - locator resolved to <button class="sec" value="next" name="advance">Jump to next timer</button>
  - attempting click action
    - waiting for element to be visible, enabled and stable
    - element is not stable
  - retrying click action
    - waiting for element to be visible, enabled and stable
  - element was detached from the DOM, retrying

```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - link "Skip to content" [ref=e2] [cursor=pointer]:
    - /url: "#main"
  - banner [ref=e3]:
    - link "Basil & BrassRSVP to headcount" [ref=e4] [cursor=pointer]:
      - /url: /
    - 'generic "Dry run: emails are written to the Mailbox, none are sent" [ref=e5]': Dry run
    - navigation "Main" [ref=e6]:
      - link "Events" [ref=e7] [cursor=pointer]:
        - /url: /
      - link "Design" [ref=e8] [cursor=pointer]:
        - /url: /design
      - link "AI cost" [ref=e9] [cursor=pointer]:
        - /url: /admin/cost
  - main [ref=e10]:
    - generic [ref=e11]: Updated 4s ago
    - generic [ref=e12]:
      - heading "Client Dinner (tight capacity)" [level=1] [ref=e13]
      - generic "Event ID" [ref=e14]: "[EV-V02]"
      - 'generic "Dry run: emails are written to the Mailbox, none are sent" [ref=e15]': Dry run
      - generic [ref=e16]: Awaiting approval
    - paragraph [ref=e17]: Host host@example.com · capacity 8 · reminder gap 15 min · RSVP window 45 min · times in your time zone (Asia/Calcutta) · 01 Dec, 18:08:26
    - generic [ref=e18]:
      - generic [ref=e19]: Dry run.
      - generic [ref=e20]: Emails are written to the Mailbox. None are sent.
    - generic [ref=e21]:
      - generic [ref=e22]: Mock reader.
      - generic [ref=e23]: Replies are read by keyword rules, not the AI. Testing only.
    - alert [ref=e24]:
      - generic [ref=e25]: 1 VIP has not replied.
      - generic [ref=e26]:
        - text: G002 is not counted and the seats were released.
        - link "See alerts" [ref=e27] [cursor=pointer]:
          - /url: /e/mEB6geLYSbZ0cyX9PzO7TNVf?tab=alerts
    - navigation "Event sections" [ref=e28]:
      - link "Board" [ref=e29] [cursor=pointer]:
        - /url: /e/mEB6geLYSbZ0cyX9PzO7TNVf?tab=board
      - link "Alerts1 open" [ref=e30] [cursor=pointer]:
        - /url: /e/mEB6geLYSbZ0cyX9PzO7TNVf?tab=alerts
        - text: Alerts1
      - link "Close out" [ref=e31] [cursor=pointer]:
        - /url: /e/mEB6geLYSbZ0cyX9PzO7TNVf?tab=closeout
      - link "Mailbox (28)" [ref=e32] [cursor=pointer]:
        - /url: /e/mEB6geLYSbZ0cyX9PzO7TNVf?tab=mailbox
      - link "Log" [ref=e33] [cursor=pointer]:
        - /url: /e/mEB6geLYSbZ0cyX9PzO7TNVf?tab=log
    - region "Timeline" [ref=e34]:
      - heading "Timeline" [level=2] [ref=e35]
      - generic [ref=e36]:
        - 'img "Timeline: Invite at 18:06:26, Reminder 1 at 18:21:26, Reminder 2 at 18:36:26, Window closes at 18:51:26" [ref=e37]':
          - generic [ref=e40]:
            - generic [aria-hidden] [ref=e41]: ✓
            - generic [ref=e42]: Invite
            - text: t = 0 min18:06:26
          - generic [ref=e43]:
            - generic [aria-hidden] [ref=e44]: ✓
            - generic [ref=e45]: Reminder 1
            - text: t = 15 min18:21:26
          - generic [ref=e46]:
            - generic [aria-hidden] [ref=e47]: ✓
            - generic [ref=e48]: Reminder 2
            - text: t = 30 min18:36:26
          - generic [ref=e49]:
            - generic [aria-hidden] [ref=e50]: ✓
            - generic [ref=e51]: Window closes
            - text: t = 45 min18:51:26
        - paragraph [ref=e52]: The window has closed.
    - region "Seats" [ref=e53]:
      - heading "Seats" [level=2] [ref=e54]
      - generic [ref=e55]:
        - generic [ref=e56]:
          - generic [ref=e57]: "8"
          - text: Capacity
        - generic [ref=e58]:
          - generic [ref=e59]: "4"
          - text: Reserved for VIPs (2 each)
        - generic [ref=e60]:
          - generic [ref=e61]: "0"
          - text: Confirmed (with plus-ones)
        - generic [ref=e62]:
          - generic [ref=e63]: "0"
          - text: Waitlisted guests
        - generic [ref=e64]:
          - generic [ref=e65]: "4"
          - text: Open seats
        - generic [ref=e66]:
          - generic [ref=e67]: "0"
          - text: Final headcount
      - generic [ref=e69]:
        - 'img "Capacity 8: 4 reserved for VIPs, 0 other seats confirmed, 4 open" [ref=e70]'
        - generic [ref=e73]:
          - generic [ref=e74]: Reserved for VIPs 4
          - generic [ref=e76]: Other confirmed 0
          - generic [ref=e78]: Open 4
    - region "Replies" [ref=e80]:
      - heading "Replies" [level=2] [ref=e81]
      - list "Reply funnel" [ref=e82]:
        - listitem [ref=e83]:
          - generic [ref=e84]:
            - generic [ref=e85]: "10"
            - text: Invited
        - listitem [ref=e86]:
          - generic [ref=e87]:
            - generic [ref=e88]: "3"
            - text: Replied
        - listitem [ref=e89]:
          - generic [ref=e90]:
            - generic [ref=e91]: "0"
            - text: Coming
        - listitem [ref=e92]:
          - generic [ref=e93]:
            - generic [ref=e94]: "1"
            - text: Declined
        - listitem [ref=e95]:
          - generic [ref=e96]:
            - generic [ref=e97]: "2"
            - text: On hold
        - listitem [ref=e98]:
          - generic [ref=e99]:
            - generic [ref=e100]: "7"
            - text: No reply
        - listitem [ref=e101]:
          - generic [ref=e102]:
            - generic [ref=e103]: "0"
            - text: Opted out
        - listitem [ref=e104]:
          - generic [ref=e105]:
            - generic [ref=e106]: "0"
            - text: Waitlisted
    - generic [ref=e107]:
      - region "Needs you" [ref=e108]:
        - heading "Needs you" [level=2] [ref=e109]
        - list [ref=e110]:
          - listitem [ref=e111]:
            - generic [ref=e112]: VIP G002
            - text: has not replied. Not counted.
            - link "Open" [ref=e113] [cursor=pointer]:
              - /url: /e/mEB6geLYSbZ0cyX9PzO7TNVf?tab=alerts
      - region "Latest activity" [ref=e114]:
        - heading "Latest activity" [level=2] [ref=e115]
        - list "Latest activity, scrollable" [ref=e116]:
          - listitem [ref=e117]:
            - text: 18:06:31 Email ESCALATION to host/caterer
            - generic [ref=e118]: (sent)
          - listitem [ref=e119]:
            - text: 18:06:31 Email Final headcount to host/caterer
            - generic [ref=e120]: (sent)
          - listitem [ref=e121]:
            - text: 18:06:31 Email Reminder 2 to G007
            - generic [ref=e122]: (sent)
          - listitem [ref=e123]:
            - text: 18:06:31 Email Reminder 2 to G010
            - generic [ref=e124]: (sent)
          - listitem [ref=e125]:
            - text: 18:06:31 Email Reminder 2 to G008
            - generic [ref=e126]: (sent)
          - listitem [ref=e127]:
            - text: 18:06:31 Email Reminder 2 to G009
            - generic [ref=e128]: (sent)
          - listitem [ref=e129]:
            - text: 18:06:31 Email Reminder 2 to G006
            - generic [ref=e130]: (sent)
          - listitem [ref=e131]:
            - text: 18:06:31 Email Reminder 2 to G002
            - generic [ref=e132]: (sent)
          - listitem [ref=e133]:
            - text: 18:06:31 Email Reminder 2 to G005
            - generic [ref=e134]: (sent)
          - listitem [ref=e135]:
            - text: 18:06:30 Email Reminder 1 to G010
            - generic [ref=e136]: (sent)
          - listitem [ref=e137]:
            - text: 18:06:30 Email Reminder 1 to G005
            - generic [ref=e138]: (sent)
          - listitem [ref=e139]:
            - text: 18:06:30 Email Reminder 1 to G002
            - generic [ref=e140]: (sent)
          - listitem [ref=e141]:
            - text: 18:06:30 Email Reminder 1 to G006
            - generic [ref=e142]: (sent)
          - listitem [ref=e143]:
            - text: 18:06:30 Email Reminder 1 to G008
            - generic [ref=e144]: (sent)
    - region "Guests" [ref=e145]:
      - heading "Guests" [level=2] [ref=e146]
      - generic [ref=e147]:
        - search [ref=e148]:
          - generic [ref=e149]: Search guests by name or ID
          - searchbox "Search guests by name or ID" [ref=e150]
          - generic [ref=e151]: Filter by status
          - combobox "Filter by status" [ref=e152]:
            - option "All statuses" [selected]
            - option "Declined"
            - option "VIP silent"
            - option "Unclear, not attending"
            - option "No reply"
          - generic [ref=e153]:
            - checkbox "VIPs only" [ref=e154]
            - text: VIPs only
          - generic [ref=e155]:
            - checkbox "Needs me" [ref=e156]
            - text: Needs me
          - generic [ref=e157]: 10 of 10
          - button "Export CSV" [ref=e158] [cursor=pointer]
        - region "Guest table, scrollable" [ref=e159]:
          - table "Guests of EV-V02" [ref=e160]:
            - caption [ref=e161]: Guests of EV-V02
            - rowgroup [ref=e162]:
              - row [ref=e163]:
                - columnheader "ID ▲" [ref=e164]:
                  - button "ID ▲" [ref=e165] [cursor=pointer]
                - columnheader "Name" [ref=e166]:
                  - button "Name" [ref=e167] [cursor=pointer]
                - columnheader "VIP" [ref=e168]
                - columnheader "Status" [ref=e169]:
                  - button "Status" [ref=e170] [cursor=pointer]
                - columnheader "Seats" [ref=e171]:
                  - button "Seats" [ref=e172] [cursor=pointer]
                - columnheader "Diet" [ref=e173]
                - columnheader "Last event" [ref=e174]:
                  - button "Last event" [ref=e175] [cursor=pointer]
                - columnheader "Reminders" [ref=e176]
                - columnheader "Next action" [ref=e177]
                - columnheader "Flags" [ref=e178]
            - rowgroup [ref=e179]:
              - row [ref=e180]:
                - cell "G001" [ref=e181]
                - cell [ref=e182]:
                  - link "Neha Joshi" [ref=e183] [cursor=pointer]:
                    - /url: /e/mEB6geLYSbZ0cyX9PzO7TNVf/g/G001
                - cell [ref=e184]:
                  - generic [ref=e185]:
                    - generic [aria-hidden] [ref=e186]: ★
                    - text: VIP
                - cell [ref=e187]:
                  - generic [ref=e188]:
                    - generic [aria-hidden] [ref=e189]: ✕
                    - text: Declined
                - cell "0" [ref=e190]
                - cell "–" [ref=e191]
                - cell "Reply received 18:06:28" [ref=e192]
                - cell "0/2" [ref=e193]
                - cell "–" [ref=e194]
                - cell [ref=e195]
              - row [ref=e196]:
                - cell "G002" [ref=e197]
                - cell [ref=e198]:
                  - link "Raj Mehta" [ref=e199] [cursor=pointer]:
                    - /url: /e/mEB6geLYSbZ0cyX9PzO7TNVf/g/G002
                - cell [ref=e200]:
                  - generic [ref=e201]:
                    - generic [aria-hidden] [ref=e202]: ★
                    - text: VIP
                - cell [ref=e203]:
                  - generic [ref=e204]:
                    - generic [aria-hidden] [ref=e205]: "!"
                    - text: VIP silent
                - cell "0" [ref=e206]
                - cell "–" [ref=e207]
                - cell "Reminder sent 18:06:31" [ref=e208]
                - cell "2/2" [ref=e209]
                - cell "–" [ref=e210]
                - cell [ref=e211]
              - row [ref=e212]:
                - cell "G003" [ref=e213]
                - cell [ref=e214]:
                  - link "Asha Rao" [ref=e215] [cursor=pointer]:
                    - /url: /e/mEB6geLYSbZ0cyX9PzO7TNVf/g/G003
                - cell [ref=e216]
                - cell [ref=e217]:
                  - generic [ref=e218]:
                    - generic [aria-hidden] [ref=e219]: "?"
                    - text: Unclear, not attending
                - cell "0" [ref=e220]
                - cell "–" [ref=e221]
                - cell "Clarify sent 18:06:27" [ref=e222]
                - cell "0/2 · clarify 1/1" [ref=e223]
                - cell "–" [ref=e224]
                - cell [ref=e225]
              - row [ref=e226]:
                - cell "G004" [ref=e227]
                - cell [ref=e228]:
                  - link "Kabir Shah" [ref=e229] [cursor=pointer]:
                    - /url: /e/mEB6geLYSbZ0cyX9PzO7TNVf/g/G004
                - cell [ref=e230]
                - cell [ref=e231]:
                  - generic [ref=e232]:
                    - generic [aria-hidden] [ref=e233]: "?"
                    - text: Unclear, not attending
                - cell "0" [ref=e234]
                - cell "–" [ref=e235]
                - cell "Clarify sent 18:06:28" [ref=e236]
                - cell "0/2 · clarify 1/1" [ref=e237]
                - cell "–" [ref=e238]
                - cell [ref=e239]
              - row [ref=e240]:
                - cell "G005" [ref=e241]
                - cell [ref=e242]:
                  - link "Meera Iyer" [ref=e243] [cursor=pointer]:
                    - /url: /e/mEB6geLYSbZ0cyX9PzO7TNVf/g/G005
                - cell [ref=e244]
                - cell [ref=e245]:
                  - generic [ref=e246]:
                    - generic [aria-hidden] [ref=e247]: –
                    - text: No reply
                - cell "0" [ref=e248]
                - cell "–" [ref=e249]
                - cell "Reminder sent 18:06:31" [ref=e250]
                - cell "2/2" [ref=e251]
                - cell "–" [ref=e252]
                - cell [ref=e253]
              - row [ref=e254]:
                - cell "G006" [ref=e255]
                - cell [ref=e256]:
                  - link "Dev Nair" [ref=e257] [cursor=pointer]:
                    - /url: /e/mEB6geLYSbZ0cyX9PzO7TNVf/g/G006
                - cell [ref=e258]
                - cell [ref=e259]:
                  - generic [ref=e260]:
                    - generic [aria-hidden] [ref=e261]: –
                    - text: No reply
                - cell "0" [ref=e262]
                - cell "–" [ref=e263]
                - cell "Reminder sent 18:06:31" [ref=e264]
                - cell "2/2" [ref=e265]
                - cell "–" [ref=e266]
                - cell [ref=e267]
              - row [ref=e268]:
                - cell "G007" [ref=e269]
                - cell [ref=e270]:
                  - link "Isha Kapoor" [ref=e271] [cursor=pointer]:
                    - /url: /e/mEB6geLYSbZ0cyX9PzO7TNVf/g/G007
                - cell [ref=e272]
                - cell [ref=e273]:
                  - generic [ref=e274]:
                    - generic [aria-hidden] [ref=e275]: –
                    - text: No reply
                - cell "0" [ref=e276]
                - cell "–" [ref=e277]
                - cell "Reminder sent 18:06:31" [ref=e278]
                - cell "2/2" [ref=e279]
                - cell "–" [ref=e280]
                - cell [ref=e281]
              - row [ref=e282]:
                - cell "G008" [ref=e283]
                - cell [ref=e284]:
                  - link "Arjun Rao" [ref=e285] [cursor=pointer]:
                    - /url: /e/mEB6geLYSbZ0cyX9PzO7TNVf/g/G008
                - cell [ref=e286]
                - cell [ref=e287]:
                  - generic [ref=e288]:
                    - generic [aria-hidden] [ref=e289]: –
                    - text: No reply
                - cell "0" [ref=e290]
                - cell "–" [ref=e291]
                - cell "Reminder sent 18:06:31" [ref=e292]
                - cell "2/2" [ref=e293]
                - cell "–" [ref=e294]
                - cell [ref=e295]
              - row [ref=e296]:
                - cell "G009" [ref=e297]
                - cell [ref=e298]:
                  - link "Tara Sen" [ref=e299] [cursor=pointer]:
                    - /url: /e/mEB6geLYSbZ0cyX9PzO7TNVf/g/G009
                - cell [ref=e300]
                - cell [ref=e301]:
                  - generic [ref=e302]:
                    - generic [aria-hidden] [ref=e303]: –
                    - text: No reply
                - cell "0" [ref=e304]
                - cell "–" [ref=e305]
                - cell "Reminder sent 18:06:31" [ref=e306]
                - cell "2/2" [ref=e307]
                - cell "–" [ref=e308]
                - cell [ref=e309]
              - row [ref=e310]:
                - cell "G010" [ref=e311]
                - cell [ref=e312]:
                  - link "Vikram Das" [ref=e313] [cursor=pointer]:
                    - /url: /e/mEB6geLYSbZ0cyX9PzO7TNVf/g/G010
                - cell [ref=e314]
                - cell [ref=e315]:
                  - generic [ref=e316]:
                    - generic [aria-hidden] [ref=e317]: –
                    - text: No reply
                - cell "0" [ref=e318]
                - cell "–" [ref=e319]
                - cell "Reminder sent 18:06:31" [ref=e320]
                - cell "2/2" [ref=e321]
                - cell "–" [ref=e322]
                - cell [ref=e323]
      - paragraph [ref=e324]: Email addresses are not shown here. Open a guest to see everything that happened to them.
    - generic [ref=e325]:
      - heading "After the event" [level=2] [ref=e326]
      - generic [ref=e327]:
        - generic [ref=e328]: People who actually came (optional)
        - textbox "People who actually came (optional)" [ref=e329]
        - button "Save" [ref=e330] [cursor=pointer]
  - alert [ref=e331]
```

# Test source

```ts
  1  | // Drives the real screens (S1 to S7 + design gallery), takes screenshots at desktop and phone width, and runs axe on each.
  2  | import { test, expect, type Page } from "@playwright/test";
  3  | import { AxeBuilder } from "@axe-core/playwright";
  4  | import path from "node:path";
  5  | 
  6  | const SAMPLES = path.join(__dirname, "..", "public", "samples");
  7  | const shot = (page: Page, name: string, project: string) => page.screenshot({ path: path.join(__dirname, "screenshots", `${name}-${project}.png`), fullPage: true });
  8  | async function axe(page: Page, name: string) {
  9  |   await page.waitForTimeout(450); // let the short fade-in finish: axe must not measure contrast mid-animation
  10 |   const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  11 |   const bad = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  12 |   if (bad.length) console.log(`AXE ${name}:`, bad.map((v) => `${v.id} (${v.impact}) x${v.nodes.length}: ${v.nodes[0]?.html.slice(0, 120)}`).join(" | "));
  13 |   expect(bad.map((v) => v.id), `axe serious/critical on ${name}`).toEqual([]);
  14 | }
  15 | 
  16 | test.describe.serial("screens", () => {
  17 |   let board = "";
  18 |   test("S1 upload: invalid file shows every problem and nothing starts", async ({ page }, info) => {
  19 |     await page.goto("/");
  20 |     await expect(page.getByTestId("event-file")).toBeVisible();
  21 |     await page.getByLabel(/Demo mode/).check();
  22 |     await page.getByTestId("event-file").setInputFiles(path.join(SAMPLES, "invalid_04_one_guest_has_no_email.xlsx"));
  23 |     await page.getByTestId("upload-submit").click();
  24 |     await expect(page.getByText("Nothing was sent to any guest.").first()).toBeVisible();
  25 |     await expect(page.getByText(/G002 \(row 3\): email is missing/)).toBeVisible();
  26 |     await shot(page, "S1-invalid", info.project.name); await axe(page, "S1-invalid");
  27 |   });
  28 |   test("S1 upload: valid file starts the event and opens the board", async ({ page }, info) => {
  29 |     await page.goto("/");
  30 |     await page.getByLabel(/Demo mode/).check();
  31 |     await page.getByTestId("event-file").setInputFiles(path.join(SAMPLES, "valid_02_dinner_10_guests_2_vips_tight_capacity.xlsx"));
  32 |     await page.getByTestId("upload-submit").click();
  33 |     await page.waitForURL(/\/e\//); board = new URL(page.url()).pathname;
  34 |     await expect(page.getByRole("heading", { name: "Client Dinner (tight capacity)" })).toBeVisible();
  35 |     await expect(page.getByText("[EV-V02]").first()).toBeVisible();
  36 |     await shot(page, "S2-board-start", info.project.name); await axe(page, "S2-board-start");
  37 |   });
  38 |   test("S5 simulate replies, S2 board updates", async ({ page }, info) => {
  39 |     await page.goto(`${board}?tab=mailbox`);
  40 |     for (const [g, text] of [["G003", "will bring my wife"], ["G004", "maybe, let me check"], ["G005", "can't make it"]] as const) {
  41 |       await page.selectOption("#sim-guest", { label: new RegExp(`^${g} `) as any }).catch(async () => { const opts = await page.locator("#sim-guest option").allTextContents(); const i = opts.findIndex((o) => o.startsWith(g)); await page.selectOption("#sim-guest", { index: i }); });
  42 |       await page.fill("#sim-text", text); await page.getByRole("button", { name: "Send reply" }).click(); await page.waitForLoadState("networkidle");
  43 |     }
  44 |     await shot(page, "S5-mailbox", info.project.name); await axe(page, "S5-mailbox");
  45 |     await page.goto(board); await expect(page.getByRole("heading", { name: "Needs you" })).toBeVisible();
  46 |     await shot(page, "S2-board-replies", info.project.name); await axe(page, "S2-board-replies");
  47 |   });
  48 |   test("S2 guest table filters, S6 guest page", async ({ page }, info) => {
  49 |     await page.goto(board);
  50 |     await page.getByLabel("Search guests by name or ID").fill("G003");
  51 |     await expect(page.locator("tbody tr")).toHaveCount(1);
  52 |     await page.getByRole("link", { name: /Isha|Asha|Raj|Kabir|Meera|Dev|Tara|Arjun|Vikram|Pooja|Neha/ }).first().click();
  53 |     await expect(page.getByText("Everything that happened")).toBeVisible();
  54 |     await shot(page, "S6-guest", info.project.name); await axe(page, "S6-guest");
  55 |   });
  56 |   test("close the window; S3 alerts, S4 close out, approve gate", async ({ page }, info) => {
  57 |     await page.goto(board);
> 58 |     for (let i = 0; i < 6; i++) { const b = page.getByRole("button", { name: "Jump to next timer" }); if (!(await b.count())) break; await b.click(); await page.waitForLoadState("networkidle"); }
     |                                                                                                                                              ^ Error: locator.click: Test timeout of 120000ms exceeded.
  59 |     await expect(page.getByText("Awaiting approval").first()).toBeVisible();
  60 |     await page.goto(`${board}?tab=alerts`); await expect(page.getByText("ESCALATION").first()).toBeVisible();
  61 |     await shot(page, "S3-alerts", info.project.name); await axe(page, "S3-alerts");
  62 |     await page.goto(`${board}?tab=closeout`); await expect(page.getByTestId("final-list")).toContainText("|");
  63 |     await shot(page, "S4-closeout", info.project.name); await axe(page, "S4-closeout");
  64 |     await page.getByRole("link", { name: "Approve and send to caterer" }).click();
  65 |     await expect(page.getByText(/Open VIP escalation/)).toBeVisible();
  66 |     await shot(page, "S4-approve", info.project.name); await axe(page, "S4-approve");
  67 |   });
  68 |   test("S7 cost, design gallery, home with events", async ({ page }, info) => {
  69 |     await page.goto("/admin/cost"); await shot(page, "S7-cost", info.project.name); await axe(page, "S7-cost");
  70 |     await page.goto("/design"); await shot(page, "design", info.project.name); await axe(page, "design");
  71 |     await page.goto("/"); await expect(page.getByText("Your events")).toBeVisible(); await shot(page, "S1-home", info.project.name); await axe(page, "S1-home");
  72 |   });
  73 | });
  74 | 
```
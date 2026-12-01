# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: screens.pw.ts >> screens >> close the window; S3 alerts, S4 close out, approve gate
- Location: ui-tests/screens.pw.ts:90:3

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByText('Awaiting approval').first()
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByText('Awaiting approval').first() with timeout 5000ms
  - waiting for getByText('Awaiting approval').first()

```

```yaml
- link "Skip to content":
  - /url: "#main"
- banner:
  - link "Basil & BrassRSVP to headcount":
    - /url: /
  - text: Live
  - navigation "Main":
    - link "New event":
      - /url: /#start
    - link "Events":
      - /url: /events
- main:
  - text: Updated 4s ago
  - heading "Client Dinner (tight capacity)" [level=1]
  - text: "[EV-V02] Dry run Window open"
  - paragraph: Host host@example.com · capacity 8 · reminder gap 15 min · RSVP window 45 min · times in your time zone (UTC) · 01 Dec, 13:49:23
  - text: Dry run. Emails are written to the Emails tab. None are sent.
  - navigation "Event sections":
    - link "Guests & headcount":
      - /url: /e/A_VVI7oLgUbRi98KQTynFyYx?tab=guests
    - link "Host alerts":
      - /url: /e/A_VVI7oLgUbRi98KQTynFyYx?tab=alerts
    - link "Emails":
      - /url: /e/A_VVI7oLgUbRi98KQTynFyYx?tab=emails
    - link "Settings":
      - /url: /e/A_VVI7oLgUbRi98KQTynFyYx?tab=settings
    - paragraph:
      - text: Window open ·
      - link "New event":
        - /url: /
  - region "Headcount":
    - heading "Headcount" [level=2]
    - paragraph: "0"
    - paragraph: Headcount so far (if the window closed now) · capacity 8
    - 'img "Capacity 8: 4 reserved for VIPs, 0 other seats confirmed, 4 open"'
    - text: Reserved for VIPs 4 Other confirmed 0 Open 4 8 Capacity 4 Reserved for VIPs (2 each) 0 Confirmed (with plus-ones) 0 Waitlisted guests 4 Open seats
  - region "Timeline":
    - heading "Timeline" [level=2]
    - 'img "Timeline: Invite at 13:49:00, Reminder 1 at 14:04:00, Reminder 2 at 14:19:00, Window closes at 14:34:00"': Invite t = 0 min 13:49:00 Reminder 1 t = 15 min 14:04:00 Reminder 2 t = 30 min 14:19:00 Window closes t = 45 min 14:34:00 now
    - paragraph: "Next: Reminder 1 at 14:04:00, in 14 min 37 s."
    - button "Tick now"
    - button "+1 min and tick"
    - button "+15 min (one gap) and tick"
    - button "Jump to next timer"
    - text: Test mode. Not part of the case.
  - region "Confirmed VIPs (0)":
    - heading "Confirmed VIPs (0)" [level=2]
    - paragraph: No VIP has confirmed yet.
    - paragraph: "Still to answer: G001, G002. Their two seats are held until the window closes."
  - region "Confirmed guests (0)":
    - heading "Confirmed guests (0)" [level=2]
    - paragraph: No other guest has confirmed yet.
  - region "Replies":
    - heading "Replies" [level=2]
    - list "Reply funnel":
      - listitem: 10 Invited
      - listitem: 0 Replied
      - listitem: 0 Coming
      - listitem: 0 Declined
      - listitem: 0 On hold
      - listitem: 10 No reply
      - listitem: 0 Opted out
      - listitem: 0 Waitlisted
  - region "All guests":
    - heading "All guests" [level=2]
    - search:
      - text: Search guests by name or ID
      - searchbox "Search guests by name or ID"
      - text: Filter by status
      - combobox "Filter by status":
        - option "All statuses" [selected]
        - option "Invited"
      - checkbox "VIPs only"
      - text: VIPs only
      - checkbox "Needs me"
      - text: Needs me 10 of 10
      - button "Export CSV"
    - region "Guest table, scrollable":
      - table "Guests of EV-V02":
        - caption: Guests of EV-V02
        - rowgroup:
          - row "ID ▲ Name VIP Status Seats Diet Last event Reminders Next action Flags":
            - columnheader "ID ▲":
              - button "ID ▲"
            - columnheader "Name":
              - button "Name"
            - columnheader "VIP"
            - columnheader "Status":
              - button "Status"
            - columnheader "Seats":
              - button "Seats"
            - columnheader "Diet"
            - columnheader "Last event":
              - button "Last event"
            - columnheader "Reminders"
            - columnheader "Next action"
            - columnheader "Flags"
        - rowgroup:
          - row "G001 Neha Joshi VIP Invited 0 – Invite sent 13:49:02 0/2 Reminder 1 at 14:04:00":
            - cell "G001"
            - cell "Neha Joshi":
              - link "Neha Joshi":
                - /url: /e/A_VVI7oLgUbRi98KQTynFyYx/g/G001
            - cell "VIP"
            - cell "Invited"
            - cell "0"
            - cell "–"
            - cell "Invite sent 13:49:02"
            - cell "0/2"
            - cell "Reminder 1 at 14:04:00"
            - cell
          - row "G002 Raj Mehta VIP Invited 0 – Invite sent 13:49:02 0/2 Reminder 1 at 14:04:00":
            - cell "G002"
            - cell "Raj Mehta":
              - link "Raj Mehta":
                - /url: /e/A_VVI7oLgUbRi98KQTynFyYx/g/G002
            - cell "VIP"
            - cell "Invited"
            - cell "0"
            - cell "–"
            - cell "Invite sent 13:49:02"
            - cell "0/2"
            - cell "Reminder 1 at 14:04:00"
            - cell
          - row "G003 Asha Rao Invited 0 – Invite sent 13:49:02 0/2 Reminder 1 at 14:04:00":
            - cell "G003"
            - cell "Asha Rao":
              - link "Asha Rao":
                - /url: /e/A_VVI7oLgUbRi98KQTynFyYx/g/G003
            - cell
            - cell "Invited"
            - cell "0"
            - cell "–"
            - cell "Invite sent 13:49:02"
            - cell "0/2"
            - cell "Reminder 1 at 14:04:00"
            - cell
          - row "G004 Kabir Shah Invited 0 – Invite sent 13:49:02 0/2 Reminder 1 at 14:04:00":
            - cell "G004"
            - cell "Kabir Shah":
              - link "Kabir Shah":
                - /url: /e/A_VVI7oLgUbRi98KQTynFyYx/g/G004
            - cell
            - cell "Invited"
            - cell "0"
            - cell "–"
            - cell "Invite sent 13:49:02"
            - cell "0/2"
            - cell "Reminder 1 at 14:04:00"
            - cell
          - row "G005 Meera Iyer Invited 0 – Invite sent 13:49:02 0/2 Reminder 1 at 14:04:00":
            - cell "G005"
            - cell "Meera Iyer":
              - link "Meera Iyer":
                - /url: /e/A_VVI7oLgUbRi98KQTynFyYx/g/G005
            - cell
            - cell "Invited"
            - cell "0"
            - cell "–"
            - cell "Invite sent 13:49:02"
            - cell "0/2"
            - cell "Reminder 1 at 14:04:00"
            - cell
          - row "G006 Dev Nair Invited 0 – Invite sent 13:49:02 0/2 Reminder 1 at 14:04:00":
            - cell "G006"
            - cell "Dev Nair":
              - link "Dev Nair":
                - /url: /e/A_VVI7oLgUbRi98KQTynFyYx/g/G006
            - cell
            - cell "Invited"
            - cell "0"
            - cell "–"
            - cell "Invite sent 13:49:02"
            - cell "0/2"
            - cell "Reminder 1 at 14:04:00"
            - cell
          - row "G007 Isha Kapoor Invited 0 – Invite sent 13:49:02 0/2 Reminder 1 at 14:04:00":
            - cell "G007"
            - cell "Isha Kapoor":
              - link "Isha Kapoor":
                - /url: /e/A_VVI7oLgUbRi98KQTynFyYx/g/G007
            - cell
            - cell "Invited"
            - cell "0"
            - cell "–"
            - cell "Invite sent 13:49:02"
            - cell "0/2"
            - cell "Reminder 1 at 14:04:00"
            - cell
          - row "G008 Arjun Rao Invited 0 – Invite sent 13:49:02 0/2 Reminder 1 at 14:04:00":
            - cell "G008"
            - cell "Arjun Rao":
              - link "Arjun Rao":
                - /url: /e/A_VVI7oLgUbRi98KQTynFyYx/g/G008
            - cell
            - cell "Invited"
            - cell "0"
            - cell "–"
            - cell "Invite sent 13:49:02"
            - cell "0/2"
            - cell "Reminder 1 at 14:04:00"
            - cell
          - row "G009 Tara Sen Invited 0 – Invite sent 13:49:02 0/2 Reminder 1 at 14:04:00":
            - cell "G009"
            - cell "Tara Sen":
              - link "Tara Sen":
                - /url: /e/A_VVI7oLgUbRi98KQTynFyYx/g/G009
            - cell
            - cell "Invited"
            - cell "0"
            - cell "–"
            - cell "Invite sent 13:49:02"
            - cell "0/2"
            - cell "Reminder 1 at 14:04:00"
            - cell
          - row "G010 Vikram Das Invited 0 – Invite sent 13:49:02 0/2 Reminder 1 at 14:04:00":
            - cell "G010"
            - cell "Vikram Das":
              - link "Vikram Das":
                - /url: /e/A_VVI7oLgUbRi98KQTynFyYx/g/G010
            - cell
            - cell "Invited"
            - cell "0"
            - cell "–"
            - cell "Invite sent 13:49:02"
            - cell "0/2"
            - cell "Reminder 1 at 14:04:00"
            - cell
    - paragraph: Email addresses are not shown here. Open a guest to see everything that happened to them.
  - region "Latest activity":
    - heading "Latest activity" [level=2]
    - list "Latest activity, scrollable":
      - listitem: 13:49:02 Email Invite to G008 (sent)
      - listitem: 13:49:02 Email Invite to G009 (sent)
      - listitem: 13:49:02 Email Invite to G004 (sent)
      - listitem: 13:49:02 Email Invite to G003 (sent)
      - listitem: 13:49:02 Email Invite to G001 (sent)
      - listitem: 13:49:02 Email Invite to G006 (sent)
      - listitem: 13:49:02 Email Invite to G007 (sent)
      - listitem: 13:49:02 Email Invite to G002 (sent)
      - listitem: 13:49:02 Email Invite to G010 (sent)
      - listitem: 13:49:02 Email Invite to G005 (sent)
  - region "Close out and approve":
    - heading "Close out and approve" [level=2]
    - text: Not yet. The window is still open. This is a preview of the final list if it closed now. Approval opens when the window closes (01 Dec, 14:34:00).
    - heading "Final list (preview)" [level=3]
    - text: G001 | NO_REPLY | 0 G002 | NO_REPLY | 0 G003 | NO_REPLY | 0 G004 | NO_REPLY | 0 G005 | NO_REPLY | 0 G006 | NO_REPLY | 0 G007 | NO_REPLY | 0 G008 | NO_REPLY | 0 G009 | NO_REPLY | 0 G010 | NO_REPLY | 0
    - button "Copy final list"
    - paragraph: Total headcount (including plus-ones)
    - paragraph: "0"
    - paragraph: Veg 0 · Non-veg 0 · Jain 0 · Not stated 0
    - heading "What the caterer will receive" [level=3]
    - paragraph: "To: the address you type when you approve"
    - paragraph: "[EV-V02] Headcount"
    - text: "Headcount for Client Dinner (tight capacity): 0"
    - paragraph: Only the total number. No names, no dietary detail. Sent once.
- alert
```

# Test source

```ts
  1   | // Drives the real screens (S1 to S7 + design gallery), takes screenshots at desktop and phone width, and runs axe on each.
  2   | import { test, expect, type Page } from "@playwright/test";
  3   | import { AxeBuilder } from "@axe-core/playwright";
  4   | import path from "node:path";
  5   | 
  6   | const SAMPLES = path.join(__dirname, "..", "public", "samples");
  7   | const shot = (page: Page, name: string, project: string) => page.screenshot({ path: path.join(__dirname, "screenshots", `${name}-${project}.png`), fullPage: true });
  8   | async function axe(page: Page, name: string) {
  9   |   await page.waitForTimeout(450); // let the short fade-in finish: axe must not measure contrast mid-animation
  10  |   const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  11  |   const bad = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  12  |   if (bad.length) console.log(`AXE ${name}:`, bad.map((v) => `${v.id} (${v.impact}) x${v.nodes.length}: ${v.nodes[0]?.html.slice(0, 120)}`).join(" | "));
  13  |   expect(bad.map((v) => v.id), `axe serious/critical on ${name}`).toEqual([]);
  14  | }
  15  | 
  16  | test.describe.serial("screens", () => {
  17  |   let board = "";
  18  |   test("S0 landing: greeting, then how it works, then the upload", async ({ page }, info) => {
  19  |     await page.goto("/");
  20  |     await expect(page.getByRole("heading", { name: /right headcount/ })).toBeVisible();
  21  |     await expect(page.getByText(/Good (morning|afternoon|evening)/)).toBeVisible();
  22  |     await shot(page, "S0-landing", info.project.name); await axe(page, "S0-landing");
  23  |     await page.getByRole("link", { name: "Let's get started" }).click();
  24  |     await expect(page.getByRole("heading", { name: "How it works" })).toBeInViewport();
  25  |     await shot(page, "S0-how", info.project.name); await axe(page, "S0-how");
  26  |     await page.getByRole("link", { name: "Upload your file" }).click();
  27  |     await expect(page.getByTestId("event-file")).toBeInViewport();
  28  |     await expect(page.getByRole("link", { name: "AI cost" })).toHaveCount(0); await expect(page.getByRole("link", { name: "Design" })).toHaveCount(0);
  29  |   });
  30  |   test("S0b two events in one file start both", async ({ page }) => {
  31  |     await page.goto("/"); await page.getByLabel(/Demo mode/).check();
  32  |     await page.getByTestId("event-file").setInputFiles(path.join(SAMPLES, "valid_08_two_events_in_one_file.xlsx"));
  33  |     await page.getByTestId("upload-submit").click(); await page.waitForURL(/\/events/);
  34  |     await expect(page.getByRole("heading", { name: "Launch Dinner" })).toBeVisible(); await expect(page.getByRole("heading", { name: "Partner Lunch" })).toBeVisible();
  35  |   });
  36  |   test("S1 upload: invalid file shows every problem and nothing starts", async ({ page }, info) => {
  37  |     await page.goto("/");
  38  |     await expect(page.getByTestId("event-file")).toBeVisible();
  39  |     await page.getByLabel(/Demo mode/).check();
  40  |     await page.getByTestId("event-file").setInputFiles(path.join(SAMPLES, "invalid_04_one_guest_has_no_email.xlsx"));
  41  |     await page.getByTestId("upload-submit").click();
  42  |     await expect(page.getByText("Nothing was sent to any guest.").first()).toBeVisible();
  43  |     await expect(page.getByText(/G002 \(row 3\): email is missing/)).toBeVisible();
  44  |     await shot(page, "S1-invalid", info.project.name); await axe(page, "S1-invalid");
  45  |     await page.getByTestId("remove-file").click();
  46  |     await expect(page.getByText("Nothing was sent to any guest.")).toHaveCount(0); await expect(page.getByTestId("event-file")).toHaveValue("");
  47  |   });
  48  |   test("S1 upload: valid file starts the event and opens the board", async ({ page }, info) => {
  49  |     await page.goto("/");
  50  |     await page.getByLabel(/Demo mode/).check();
  51  |     await page.getByTestId("event-file").setInputFiles(path.join(SAMPLES, "valid_02_dinner_10_guests_2_vips_tight_capacity.xlsx"));
  52  |     await page.getByTestId("upload-submit").click();
  53  |     await page.waitForURL(/\/e\//); board = new URL(page.url()).pathname;
  54  |     await expect(page.getByRole("heading", { name: "Client Dinner (tight capacity)" })).toBeVisible();
  55  |     await expect(page.getByText("[EV-V02]").first()).toBeVisible();
  56  |     await shot(page, "S2-board-start", info.project.name); await axe(page, "S2-board-start");
  57  |   });
  58  |   test("S5 simulate replies, S2 board updates", async ({ page }, info) => {
  59  |     await page.goto(`${board}?tab=mailbox`);
  60  |     for (const [g, text] of [["G003", "will bring my wife"], ["G004", "maybe, let me check"], ["G005", "can't make it"]] as const) {
  61  |       await page.selectOption("#sim-guest", { label: new RegExp(`^${g} `) as any }).catch(async () => { const opts = await page.locator("#sim-guest option").allTextContents(); const i = opts.findIndex((o) => o.startsWith(g)); await page.selectOption("#sim-guest", { index: i }); });
  62  |       await page.fill("#sim-text", text); await page.getByRole("button", { name: "Send reply" }).click(); await page.waitForLoadState("networkidle");
  63  |     }
  64  |     await shot(page, "S5-mailbox", info.project.name); await axe(page, "S5-mailbox");
  65  |     await page.goto(board); await expect(page.getByRole("heading", { name: "Confirmed VIPs (0)" })).toBeVisible(); await expect(page.getByRole("heading", { name: /Confirmed guests/ })).toBeVisible();
  66  |     await shot(page, "S2-board-replies", info.project.name); await axe(page, "S2-board-replies");
  67  |   });
  68  |   test("S2 guest table filters, S6 guest page", async ({ page }, info) => {
  69  |     await page.goto(board);
  70  |     await page.getByLabel("Search guests by name or ID").fill("G003");
  71  |     await expect(page.locator("tbody tr")).toHaveCount(1);
  72  |     await page.getByRole("link", { name: /Isha|Asha|Raj|Kabir|Meera|Dev|Tara|Arjun|Vikram|Pooja|Neha/ }).first().click();
  73  |     await expect(page.getByText("Everything that happened")).toBeVisible();
  74  |     await shot(page, "S6-guest", info.project.name); await axe(page, "S6-guest");
  75  |   });
  76  |   test("S8 sidebar has four tabs; settings: bad rule blocked, good rule saved", async ({ page }, info) => {
  77  |     await page.goto(board);
  78  |     const nav = page.getByRole("navigation", { name: "Event sections" });
  79  |     for (const n of ["Guests & headcount", "Host alerts", "Emails", "Settings"]) await expect(nav.getByRole("link", { name: new RegExp(n) })).toBeVisible();
  80  |     await nav.getByRole("link", { name: /Settings/ }).click();
  81  |     await page.getByLabel("RSVP window (minutes)").fill("5");
  82  |     await page.getByTestId("save-rules").click();
  83  |     await expect(page.getByText("Not saved.")).toBeVisible(); await expect(page.getByText(/shorter than the reminder gap/)).toBeVisible();
  84  |     await shot(page, "S8-settings-error", info.project.name); await axe(page, "S8-settings-error");
  85  |     await page.getByLabel("RSVP window (minutes)").fill("60"); await page.getByLabel("Venue capacity (seats)").fill("10");
  86  |     await page.getByTestId("save-rules").click();
  87  |     await expect(page.getByText("Saved.")).toBeVisible(); await expect(page.getByLabel("Venue capacity (seats)")).toHaveValue("10");
  88  |     await shot(page, "S8-settings", info.project.name); await axe(page, "S8-settings");
  89  |   });
  90  |   test("close the window; S3 alerts, S4 close out, approve gate", async ({ page }, info) => {
  91  |     await page.goto(board);
  92  |     for (let i = 0; i < 6; i++) { const b = page.getByRole("button", { name: "Jump to next timer" }); if (!(await b.count())) break; await b.click(); await page.waitForTimeout(1500); }
> 93  |     await expect(page.getByText("Awaiting approval").first()).toBeVisible();
      |                                                               ^ Error: expect(locator).toBeVisible() failed
  94  |     await page.goto(`${board}?tab=alerts`); await expect(page.getByText("ESCALATION").first()).toBeVisible();
  95  |     await shot(page, "S3-alerts", info.project.name); await axe(page, "S3-alerts");
  96  |     await page.goto(`${board}?tab=closeout`); await expect(page.getByTestId("final-list")).toContainText("|");
  97  |     await shot(page, "S4-closeout", info.project.name); await axe(page, "S4-closeout");
  98  |     await page.getByRole("link", { name: "Approve and send to caterer" }).click();
  99  |     await expect(page.getByText(/Open VIP escalation/)).toBeVisible();
  100 |     await shot(page, "S4-approve", info.project.name); await axe(page, "S4-approve");
  101 |   });
  102 |   test("S7 cost, design gallery, home with events", async ({ page }, info) => {
  103 |     await page.goto("/admin/cost"); await shot(page, "S7-cost", info.project.name); await axe(page, "S7-cost");
  104 |     await page.goto("/design"); await shot(page, "design", info.project.name); await axe(page, "design");
  105 |     await page.goto("/events"); await expect(page.getByRole("heading", { name: "Your events" })).toBeVisible(); await shot(page, "S1-events", info.project.name); await axe(page, "S1-events");
  106 |   });
  107 | });
  108 | 
```
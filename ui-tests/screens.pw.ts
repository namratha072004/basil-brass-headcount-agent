// Drives the real screens (S1 to S7 + design gallery), takes screenshots at desktop and phone width, and runs axe on each.
import { test, expect, type Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import path from "node:path";
import * as XLSX from "xlsx";

const SAMPLES = path.join(__dirname, "..", "public", "samples");
const shot = (page: Page, name: string, project: string) => page.screenshot({ path: path.join(__dirname, "screenshots", `${name}-${project}.png`), fullPage: true });
async function axe(page: Page, name: string) {
  await page.waitForTimeout(450); // let the short fade-in finish: axe must not measure contrast mid-animation
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  const bad = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  if (bad.length) console.log(`AXE ${name}:`, bad.map((v) => `${v.id} (${v.impact}) x${v.nodes.length}: ${v.nodes[0]?.html.slice(0, 120)}`).join(" | "));
  expect(bad.map((v) => v.id), `axe serious/critical on ${name}`).toEqual([]);
}

test.describe.serial("screens", () => {
  let board = "";
  test("S0 landing: greeting, then how it works, then the upload", async ({ page }, info) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /right headcount/ })).toBeVisible();
    await expect(page.getByText(/Good (morning|afternoon|evening)/)).toBeVisible();
    await shot(page, "S0-landing", info.project.name); await axe(page, "S0-landing");
    await page.getByRole("link", { name: "Let's get started" }).click();
    await expect(page.getByRole("heading", { name: "How it works" })).toBeInViewport();
    await shot(page, "S0-how", info.project.name); await axe(page, "S0-how");
    await page.getByRole("link", { name: "Upload your file" }).click();
    await expect(page.getByTestId("event-file")).toBeInViewport();
    await expect(page.getByRole("link", { name: "AI cost" })).toHaveCount(0); await expect(page.getByRole("link", { name: "Design" })).toHaveCount(0);
  });
  test("S0b mode badge shows; a two-event file is rejected (one file is one event)", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("upload-mode")).toHaveText("DEMO");
    await expect(page.getByLabel(/Demo mode/)).toBeChecked();
    await page.getByTestId("event-file").setInputFiles(path.join(SAMPLES, "valid_08_two_events_in_one_file.xlsx"));
    await page.getByTestId("upload-submit").click();
    await expect(page.getByText(/exactly one \(one event per file\)/)).toBeVisible();
    await expect(page.getByText("Nothing was sent to any guest.").first()).toBeVisible();
  });
  test("S1 upload: invalid file shows every problem and nothing starts", async ({ page }, info) => {
    await page.goto("/");
    await expect(page.getByTestId("event-file")).toBeVisible();
    await page.getByLabel(/Demo mode/).check();
    await page.getByTestId("event-file").setInputFiles(path.join(SAMPLES, "invalid_04_one_guest_has_no_email.xlsx"));
    await page.getByTestId("upload-submit").click();
    await expect(page.getByText("Nothing was sent to any guest.").first()).toBeVisible();
    await expect(page.getByText(/G002 \(row 3\): email is missing/)).toBeVisible();
    await shot(page, "S1-invalid", info.project.name); await axe(page, "S1-invalid");
    await page.getByTestId("remove-file").click();
    await expect(page.getByText("Nothing was sent to any guest.")).toHaveCount(0); await expect(page.getByTestId("event-file")).toHaveValue("");
  });
  test("S1 upload: valid file starts the event and opens the board", async ({ page }, info) => {
    await page.goto("/");
    await page.getByLabel(/Demo mode/).check();
    await page.getByTestId("event-file").setInputFiles(path.join(SAMPLES, "valid_02_dinner_10_guests_2_vips_tight_capacity.xlsx"));
    await page.getByTestId("upload-submit").click();
    await page.waitForURL(/\/e\//); board = new URL(page.url()).pathname;
    await expect(page.getByRole("heading", { name: "Client Dinner (tight capacity)" })).toBeVisible();
    await expect(page.getByText("[EV-V02]").first()).toBeVisible();
    const stages = page.getByRole("list", { name: "Event stages" }); await expect(stages.getByRole("listitem")).toHaveCount(4); await expect(stages.locator("[aria-current=step]")).toContainText("Collecting replies");
    await expect(page.getByTestId("countdown")).toBeVisible(); await expect(page.getByRole("list", { name: "Reminders and close" })).toContainText("Window closes");
    await shot(page, "S2-board-start", info.project.name); await axe(page, "S2-board-start");
  });
  test("S5 simulate replies, S2 board updates", async ({ page }, info) => {
    await page.goto(`${board}?tab=mailbox`);
    for (const [g, text] of [["G003", "will bring my wife"], ["G004", "maybe, let me check"], ["G005", "can't make it"]] as const) {
      const val = await page.locator("#sim-guest option", { hasText: new RegExp(`^${g}\\b`) }).first().getAttribute("value"); await page.selectOption("#sim-guest", val!); await expect(page.locator("#sim-guest")).toHaveValue(val!); // exact guest, never "the first option"
      await page.fill("#sim-text", text); await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), page.getByRole("button", { name: "Send reply" }).click()]); await page.waitForLoadState("networkidle"); await page.waitForTimeout(700); // let the form re-render before the next guest is chosen
    }
    await shot(page, "S5-mailbox", info.project.name); await axe(page, "S5-mailbox");
    await page.goto(board); await expect(page.getByRole("heading", { name: "Confirmed VIPs (0)" })).toBeVisible(); await expect(page.getByRole("heading", { name: /Confirmed guests/ })).toBeVisible();
    await shot(page, "S2-board-replies", info.project.name); await axe(page, "S2-board-replies");
  });
  test("S2 guest table filters, S6 guest page", async ({ page }, info) => {
    await page.goto(board);
    await page.getByLabel("Search guests by name or ID").fill("G003");
    await expect(page.locator("tbody tr")).toHaveCount(1);
    await page.getByRole("link", { name: /Isha|Asha|Raj|Kabir|Meera|Dev|Tara|Arjun|Vikram|Pooja|Neha/ }).first().click();
    await expect(page.getByText("Everything that happened")).toBeVisible();
    await shot(page, "S6-guest", info.project.name); await axe(page, "S6-guest");
  });
  test("S8 sidebar has four tabs; settings: bad rule blocked, good rule saved", async ({ page }, info) => {
    await page.goto(board);
    const nav = page.getByRole("navigation", { name: "Event sections" });
    for (const n of ["Guests & headcount", "Host alerts", "Emails", "Settings"]) await expect(nav.getByRole("link", { name: new RegExp(n) })).toBeVisible();
    await nav.getByRole("link", { name: /Settings/ }).click();
    await page.getByLabel("RSVP window (minutes)").fill("5");
    await page.getByTestId("save-rules").click();
    await expect(page.getByText("Not saved.")).toBeVisible(); await expect(page.getByText(/shorter than the reminder gap/)).toBeVisible();
    await shot(page, "S8-settings-error", info.project.name); await axe(page, "S8-settings-error");
    await page.getByLabel("RSVP window (minutes)").fill("60"); await page.getByLabel("Venue capacity (seats)").fill("10");
    await page.getByTestId("save-rules").click();
    await expect(page.getByText("Saved.")).toBeVisible(); await expect(page.getByLabel("Venue capacity (seats)")).toHaveValue("10");
    await shot(page, "S8-settings", info.project.name); await axe(page, "S8-settings");
  });
  test("close the window; S3 alerts, S4 close out, approve gate", async ({ page }, info) => {
    await page.goto(board);
    await expect(page.getByRole("navigation", { name: "Event sections" })).toBeVisible(); // the loading screen shows first
    for (let i = 0; i < 6; i++) { const b = page.getByRole("button", { name: "Jump to next timer" }); if (!(await b.count())) break; await b.click(); await page.waitForTimeout(1500); }
    await expect(page.getByText("Awaiting approval").first()).toBeVisible();
    await page.goto(`${board}?tab=settings`); await expect(page.getByTestId("cancel-card")).toBeVisible(); await expect(page.getByRole("button", { name: "Cancel this event" })).toBeVisible(); // still cancellable while awaiting approval
    await page.goto(`${board}?tab=alerts`); await expect(page.getByText("VIP did not reply").first()).toBeVisible(); await expect(page.getByTestId("alert-summary")).toContainText("open"); await page.getByTestId("handle-alert").first().click(); await expect(page.getByText(/Handled \(1\)/)).toBeVisible();
    await shot(page, "S3-alerts", info.project.name); await axe(page, "S3-alerts");
    await page.goto(`${board}?tab=closeout`); await expect(page.getByTestId("final-list")).toContainText("|");
    await shot(page, "S4-closeout", info.project.name); await axe(page, "S4-closeout");
    await page.getByRole("link", { name: "Approve and send to caterer" }).click();
    await expect(page.getByText(/Open VIP escalation/)).toBeVisible();
    await shot(page, "S4-approve", info.project.name); await axe(page, "S4-approve");
  });
  test("S7 cost, design gallery, home with events", async ({ page }, info) => {
    await page.goto("/admin/cost"); await shot(page, "S7-cost", info.project.name); await axe(page, "S7-cost");
    await page.goto("/design"); await shot(page, "design", info.project.name); await axe(page, "design");
    await page.goto("/events"); await expect(page.getByRole("heading", { name: "All events" })).toBeVisible(); await shot(page, "S1-events", info.project.name); await axe(page, "S1-events");
  });
  test("S9 close the window now by hand (confirmation required)", async ({ page }, info) => {
    await page.goto("/"); await page.getByLabel(/Demo mode/).check();
    await page.getByTestId("event-file").setInputFiles(path.join(SAMPLES, "valid_03_other_timing_gap20_window60_with_caterer_email.xlsx"));
    await page.getByTestId("upload-submit").click(); await page.waitForURL(/\/e\//);
    const url = new URL(page.url()).pathname;
    await page.goto(`${url}?tab=settings`);
    await page.getByText("Close the window now").first().click(); // opens the explanation
    await expect(page.getByText(/This closes the RSVP window immediately/)).toBeVisible();
    await shot(page, "S9-close-now", info.project.name); await axe(page, "S9-close-now");
    await page.getByTestId("close-now").click(); // without the tick the browser refuses (required checkbox)
    await expect(page).toHaveURL(/tab=settings/);
    await page.getByTestId("close-confirm").check(); await page.getByTestId("close-now").click();
    await expect(page.getByText(/The window is closed\. The Final headcount was sent to you/)).toBeVisible();
    await expect(page.getByText("Awaiting approval").first()).toBeVisible();
  });
  test("S10 report page, CSV export, mailbox filter tabs, three-step indicator", async ({ page, request }, info) => {
    await page.goto("/"); await page.getByLabel(/Demo mode/).check();
    await expect(page.getByTestId("stepper")).toContainText("Check every row");
    await page.getByTestId("event-file").setInputFiles(path.join(SAMPLES, "invalid_04_one_guest_has_no_email.xlsx"));
    await page.getByTestId("upload-submit").click();
    await expect(page.getByText(/\(column email\)/)).toBeVisible(); await expect(page.locator(".stepper li.error")).toHaveText(/Check every row/);
    await page.getByTestId("remove-file").click();
    await page.getByTestId("event-file").setInputFiles(path.join(SAMPLES, "valid_02_dinner_10_guests_2_vips_tight_capacity.xlsx"));
    await page.getByTestId("upload-submit").click(); await page.waitForURL(/\/e\//);
    const url = new URL(page.url()).pathname;
    await page.goto(`${url}?tab=emails`);
    const filters = page.getByTestId("mail-filters");
    await expect(filters.getByRole("link", { name: /^Invite/ })).toBeVisible(); await filters.getByRole("link", { name: /^Reminder/ }).click();
    await expect(page.getByText("No emails of this type.")).toBeVisible(); await filters.getByRole("link", { name: /^Invite/ }).click();
    await expect(page.locator('[aria-label="Email list, scrollable"] a').first()).toBeVisible();
    await shot(page, "S10-emails-filter", info.project.name); await axe(page, "S10-emails-filter");
    await page.goto(`${url}/report`);
    await expect(page.getByRole("heading", { name: "Every guest and why" })).toBeVisible(); await expect(page.getByTestId("report-total")).toBeVisible();
    await expect(page.getByText(/VIP did not reply yet; two seats are still held/).first()).toBeVisible();
    await shot(page, "S10-report", info.project.name); await axe(page, "S10-report");
    const csv = await request.get(`${url}/report.csv`); expect(csv.status()).toBe(200);
    const body = await csv.text(); expect(body.split("\n")[0]).toBe("guest_id,name,vip,decision,seats,diets,reason"); expect(body).not.toMatch(/@/);
  });
  test("S11 health page, status strip, All events table with filters, Needs attention, Excel download", async ({ page, request }, info) => {
    await page.goto("/health");
    await expect(page.getByRole("heading", { name: "System health" })).toBeVisible(); await expect(page.getByRole("heading", { name: /Database/ })).toBeVisible();
    await expect(page.getByRole("heading", { name: /Outbox/ })).toBeVisible(); await expect(page.getByRole("link", { name: /Raw JSON/ })).toBeVisible();
    await expect(page.locator("a.strip")).toContainText("Database"); // the status strip is in the header
    await shot(page, "S11-health", info.project.name); await axe(page, "S11-health");
    const j = await (await request.get("/api/health")).json(); expect(j.database.ok).toBe(true); expect(JSON.stringify(j)).not.toMatch(/@/);
    await page.goto("/"); await page.getByLabel(/Demo mode/).check();
    await page.getByTestId("event-file").setInputFiles(path.join(SAMPLES, "valid_01_original_template_1_guest.xlsx"));
    await page.getByTestId("upload-submit").click(); await page.waitForURL(/\/e\//); const url = new URL(page.url()).pathname;
    await page.goto("/events"); await expect(page.getByTestId("events-table")).toBeVisible();
    await expect(page.getByTestId("event-filters").getByRole("link", { name: /^Running/ })).toBeVisible(); await page.getByTestId("event-filters").getByRole("link", { name: /^Closed/ }).click();
    await expect(page).toHaveURL(/status=closed/); await shot(page, "S11-events", info.project.name); await axe(page, "S11-events");
    await page.goto("/attention"); await expect(page.getByRole("heading", { name: "Needs attention" })).toBeVisible(); await expect(page.getByRole("heading", { name: /Emails that failed or were blocked/ })).toBeVisible();
    await shot(page, "S11-attention", info.project.name); await axe(page, "S11-attention");
    const x = await request.get(`${url}/attendance.xlsx`); expect(x.status()).toBe(200); expect(x.headers()["content-type"]).toContain("spreadsheetml"); expect((await x.body()).length).toBeGreaterThan(1000);
    await page.goto("/"); await expect(page.getByRole("heading", { name: "Recent events" })).toBeVisible();
  });
  test("S12 security: a hostile guest name is shown as plain text and runs nothing; the CSV neutralises formulas", async ({ page, request }) => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["guest_id", "name", "email", "vip"], ["G001", "<img src=x onerror=window.__xss=1>", "a@example.com", "No"], ["G002", "=HYPERLINK(\"http://evil.test\",\"x\")", "b@example.com", "No"]]), "Guests");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes"], ["EV-XSS", "Hostile names", 5, "host@example.com", 15, 45]]), "Event");
    const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
    let dialog = false; page.on("dialog", async (d) => { dialog = true; await d.dismiss(); });
    await page.goto("/"); await page.getByLabel(/Demo mode/).check();
    await page.getByTestId("event-file").setInputFiles({ name: "hostile.xlsx", mimeType: "application/octet-stream", buffer });
    await page.getByTestId("upload-submit").click(); await page.waitForURL(/\/e\//); const url = new URL(page.url()).pathname;
    await expect(page.getByText("<img src=x onerror=window.__xss=1>").first()).toBeVisible();
    await page.goto(`${url}/report`); await expect(page.getByText("<img src=x onerror=window.__xss=1>").first()).toBeVisible();
    expect(dialog).toBe(false); expect(await page.evaluate(() => (window as any).__xss)).toBeUndefined();
    const csv = await (await request.get(`${url}/report.csv`)).text(); expect(csv).toContain("'=HYPERLINK"); expect(csv).not.toMatch(/^G002,=HYPERLINK/m);
  });
});

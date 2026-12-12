// Final check (demo mode): one full event from the owner's EV-01 file on whatever UI_BASE_URL points at.
// Upload, simulate replies, tick to close, Final headcount, report, approve. Skipped when the owner's test file is not on this machine.
import { test, expect } from "@playwright/test";
import { existsSync } from "node:fs";
import path from "node:path";

const FILE = path.join(__dirname, "..", "..", "test_files", "EV-01_Annual_Client_Dinner.xlsx");
const SHOTS = path.join(__dirname, "screenshots");
test.describe("final demo check (EV-01)", () => {
  test.skip(!existsSync(FILE), "test_files/EV-01 is not on this machine");
  test.setTimeout(420_000);
  test("upload, replies, close, final headcount, report, approve", async ({ page }, info) => {
    if (info.project.name !== "desktop") test.skip();
    await page.goto("/");
    await expect(page.getByLabel(/Demo mode/)).toHaveCount(0); await expect(page.getByTestId("upload-mode")).toHaveText("DEMO");
    await page.getByTestId("event-file").setInputFiles(FILE);
    await page.getByTestId("upload-submit").click(); await page.waitForURL(/\/e\//, { timeout: 90_000 });
    const url = new URL(page.url()).pathname;
    await expect(page.getByRole("heading", { name: /Annual Client Dinner/ })).toBeVisible({ timeout: 60_000 });
    await page.screenshot({ path: path.join(SHOTS, "final-1-board.png"), fullPage: true });

    await page.goto(`${url}?tab=emails`);
    for (const [g, text] of [["G001", "yes I will come with my wife, both veg"], ["G007", "can't make it"], ["G008", "maybe, let me check"]] as const) {
      const opts = await page.locator("#sim-guest option").allTextContents(); const i = opts.findIndex((o) => o.startsWith(g));
      await page.selectOption("#sim-guest", { index: i }); await page.fill("#sim-text", text);
      await page.getByRole("button", { name: "Send reply" }).click(); await page.waitForTimeout(6000);
    }
    await page.screenshot({ path: path.join(SHOTS, "final-2-emails.png"), fullPage: true });

    await page.goto(url);
    await expect(page.getByRole("navigation", { name: "Event sections" })).toBeVisible();
    for (let i = 0; i < 14; i++) {
      if (await page.getByText("Awaiting approval").first().isVisible().catch(() => false)) break;
      const b = page.getByRole("button", { name: "Jump to next timer" });
      if (await b.count()) { await b.click(); await page.waitForTimeout(9000); await page.goto(url); await expect(page.getByRole("navigation", { name: "Event sections" })).toBeVisible(); }
    }
    await expect(page.getByText("Awaiting approval").first()).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("final-list")).toContainText("G001 | ATTENDING | 2"); // "with my wife" is a plus-one, not a reply for other guests
    await page.screenshot({ path: path.join(SHOTS, "final-3-closed.png"), fullPage: true });

    await page.goto(`${url}?tab=emails&kind=final`);
    await expect(page.getByText(/Final headcount/).first()).toBeVisible();
    await page.goto(`${url}/report`);
    await expect(page.getByRole("heading", { name: "Every guest and why" })).toBeVisible();
    await page.screenshot({ path: path.join(SHOTS, "final-4-report.png"), fullPage: true });

    await page.goto(url);
    await page.getByRole("link", { name: "Approve and send to caterer" }).click();
    await expect(page.getByRole("heading", { name: /Approve the headcount for the caterer/ })).toBeVisible();
    const caterer = page.locator("#caterer"); if (await caterer.count()) await caterer.fill("caterer@example.com");
    const ack = page.locator('input[name="ack"]'); if (await ack.count()) await ack.check();
    await page.screenshot({ path: path.join(SHOTS, "final-5-approve.png"), fullPage: true });
    await page.getByRole("button", { name: /Approve and send to the caterer/ }).click();
    await expect(page.getByText(/ONE email with the total headcount was sent to the caterer/)).toBeVisible({ timeout: 60_000 });
    await page.screenshot({ path: path.join(SHOTS, "final-6-approved.png"), fullPage: true });
    await page.goto(`${url}?tab=emails&kind=caterer`);
    await expect(page.locator('[aria-label="Email list, scrollable"] a')).toHaveCount(1);
  });
});

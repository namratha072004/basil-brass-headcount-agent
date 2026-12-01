// Run only against a LIVE-mode server that has NO Gmail keys (so nothing could ever be sent). It stops at the confirmation step and never presses Send.
import { test, expect } from "@playwright/test";
import path from "node:path";
test.skip(!process.env.LIVE_FORM_CHECK, "set LIVE_FORM_CHECK=1 against a local EMAIL_MODE=live server");
test("live form: Demo unticked by default, LIVE badge, count and first addresses shown, one confirmation, nothing sent", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByLabel(/Demo mode/)).not.toBeChecked(); await expect(page.getByTestId("upload-mode")).toHaveText("LIVE");
  await page.getByTestId("event-file").setInputFiles(path.join(__dirname, "..", "public", "samples", "valid_02_dinner_10_guests_2_vips_tight_capacity.xlsx"));
  await page.getByTestId("upload-submit").click(); // "Check the file": validates only
  await expect(page.getByTestId("validation-card")).toBeVisible();
  await expect(page.getByText(/10 real emails will be sent, starting with/)).toBeVisible();
  await expect(page.getByTestId("confirm-live")).toBeVisible();
  await expect(page.getByTestId("upload-submit")).toContainText("Send invitations to 10 guests");
});

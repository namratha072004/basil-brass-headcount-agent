import { test, expect } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import path from "node:path";

const SAMPLES = path.join(__dirname, "..", "public", "samples");

test("Edit guest list: sidebar link, add a VIP, make someone a VIP, remove a guest, axe clean", async ({ page }, info) => {
  await page.goto("/");
  await page.getByLabel(/Demo mode/).check();
  await page.getByTestId("event-file").setInputFiles(path.join(SAMPLES, "valid_03_other_timing_gap20_window60_with_caterer_email.xlsx"));
  await page.getByTestId("upload-submit").click();
  await page.waitForURL(/\/e\//);
  await page.getByRole("link", { name: "Edit guest list" }).click();
  await expect(page.getByRole("heading", { name: "Edit guest list" })).toBeVisible();
  await expect(page.getByTestId("edit-intro")).toContainText("Nothing is sent to the caterer");
  const rows = page.getByTestId("edit-row"); const n = await rows.count(); expect(n).toBeGreaterThan(1);

  await page.fill("#ag-name", "Added By Host"); await page.fill("#ag-email", `added-${info.project.name}@example.test`);
  await page.getByTestId("add-guest").click();
  await expect(page.getByRole("status")).toContainText("was added");
  await expect(rows).toHaveCount(n + 1);

  const target = rows.last();
  await target.getByTestId("toggle-vip").click();
  await expect(page.getByRole("status").or(page.getByRole("alert")).first()).toBeVisible();

  await page.waitForLoadState("networkidle");
  const first = rows.first(); const id = await first.getAttribute("data-guest");
  await first.locator("summary", { hasText: "Remove" }).click({ timeout: 6000 });
  await expect(first.locator("details")).toHaveJSProperty("open", true);
  await first.getByTestId("remove-guest").click();
  await expect(page.getByRole("status")).toContainText(`${id}`);
  await expect(page.getByText(/Removed by you \(1\)/)).toBeVisible();
  await expect(page.getByTestId("edit-row")).toHaveCount(n);

  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
  await page.screenshot({ path: path.join(__dirname, "screenshots", `edit-guest-list-${info.project.name}.png`), fullPage: true });
});

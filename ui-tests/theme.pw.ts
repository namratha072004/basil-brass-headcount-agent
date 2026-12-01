import { test, expect } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";

test("theme: light by default, dark on click, remembered after reload, axe clean in dark", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.getByTestId("theme-toggle").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.waitForTimeout(600);
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  const bad = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  if (bad.length) console.log("AXE dark:", bad.map((v) => `${v.id}: ${v.nodes[0]?.html.slice(0, 140)}`).join(" | "));
  expect(bad.map((v) => v.id)).toEqual([]);
  await page.screenshot({ path: "ui-tests/screenshots/theme-dark-home.png", fullPage: false });
  await page.getByTestId("theme-toggle").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

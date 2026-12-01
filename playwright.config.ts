import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "ui-tests", testMatch: "**/*.pw.ts", timeout: 120_000, workers: 1, reporter: [["list"]],
  use: { baseURL: process.env.UI_BASE_URL || "http://localhost:3222", trace: "off", reducedMotion: "reduce" },
  projects: [{ name: "desktop", use: { viewport: { width: 1280, height: 900 } } }, { name: "phone", use: { viewport: { width: 390, height: 844 } } }],
});

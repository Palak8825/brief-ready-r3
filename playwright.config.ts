import { defineConfig, devices } from "@playwright/test";

/**
 * The main journeys in a real browser: desktop Chromium and a 390 px phone.
 * No live AI: /api/analyze and /api/match-reply are answered in the tests
 * (e2e/fixtures.ts). The confirmation link's own storage is the real route,
 * kept in memory on localhost. Run "npm run build" first.
 */
const PORT = 3111;

export default defineConfig({
  testDir: "e2e",
  timeout: 45_000,
  expect: { timeout: 12_000 },
  fullyParallel: true,
  workers: 2,
  retries: process.env.CI ? 1 : 0,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  // Your own Chrome on your computer; Playwright's Chromium in CI.
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure", ...(process.env.CI ? {} : { channel: "chrome" }) },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "phone", use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } } },
  ],
  webServer: { command: `npx next start -p ${PORT} -H localhost`, url: `http://localhost:${PORT}`, reuseExistingServer: false, timeout: 60_000, env: { GEMINI_API_KEY: "", SARVAM_API_KEY: "", KV_REST_API_URL: "", KV_REST_API_TOKEN: "" } },
});

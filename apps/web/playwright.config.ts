import { defineConfig, devices } from "@playwright/test";

// E2E_PORT lets parallel checkouts run the suite without sharing one server.
const PORT = Number(process.env.E2E_PORT ?? 4402);
const executablePath = process.env.BROWSER_PATH;
const launchOptions = executablePath ? { executablePath } : {};

// Black-box suite against the built site: run `bun run build` first. scripts/serve-dist.ts
// serves ./dist with vercel.json's headers (CSP) and clean URLs, as production does.
export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.e2e.ts",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "retain-on-failure",
    launchOptions,
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], launchOptions } },
    {
      // Pixel profile on Chromium (the device preset's default browser).
      name: "mobile",
      use: { ...devices["Pixel 7"], launchOptions },
    },
  ],
  webServer: {
    command: `bun scripts/serve-dist.ts --port ${PORT}`,
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});

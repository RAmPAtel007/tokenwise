import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;

/**
 * End-to-end tests run against a production build backed by a fresh
 * in-memory database, so every run starts from the same seeded catalog.
 * CI builds in an earlier step; locally `npm run e2e` builds first.
 */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: false, // one server, one shared in-memory DB
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 900 } }, grepInvert: /@mobile/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, grep: /@mobile/ },
  ],
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/models`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: { TOKENWISE_DB: ":memory:" },
  },
});

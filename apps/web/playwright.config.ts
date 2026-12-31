import {
  defineConfig,
  devices,
  type ReporterDescription,
} from "@playwright/test";

const { BROWSER_TEST_SERVER, CI, TEST_PARALLEL_INDEX } =
  // biome-ignore lint/style/noProcessEnv: Playwright runner flags are separate from app configuration.
  process.env;

const reporter: ReporterDescription[] = CI
  ? [["list"], ["json", { outputFile: "test-results/summary.json" }]]
  : [["list"], ["html", { open: "never" }]];
if (BROWSER_TEST_SERVER === "build")
  reporter.push(["./src/testing/browser/yjs-reporter.ts"]);

/**
 * How many test files run at once. Each worker has a server and a database of
 * its own, so files never meet in the same records.
 */
const workers = CI ? 2 : 1;
const address = (worker: number) => `http://127.0.0.1:${3100 + worker}`;

export default defineConfig({
  expect: { timeout: 15_000 },
  // Mutating specs share seeded records within a server, so a file stays whole.
  fullyParallel: false,
  maxFailures: CI ? 0 : 1,
  projects: [
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile-webkit", use: { ...devices["iPhone 13"] } },
  ],
  reporter,
  testDir: "./src",
  testMatch: "**/*.browser.spec.ts",
  timeout: 120_000,
  use: {
    // Playwright reads this file again in each worker, after it set its number.
    baseURL: address(Number(TEST_PARALLEL_INDEX ?? 0)),
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: Array.from({ length: workers }, (_, worker) => ({
    command: `pnpm exec jiti src/testing/browser/server.ts --port ${3100 + worker}`,
    gracefulShutdown: { signal: "SIGTERM" as const, timeout: 30_000 },
    reuseExistingServer: false,
    timeout: 240_000,
    // This route returns 401 without a session and also compiles the shared API.
    url: `${address(worker)}/api/trpc/tree.getChildrenPaginated`,
  })),
  workers,
});

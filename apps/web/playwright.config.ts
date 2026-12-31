import {
  defineConfig,
  devices,
  type ReporterDescription,
} from "@playwright/test";

const { BROWSER_TEST_SERVER, CI } =
  // biome-ignore lint/style/noProcessEnv: Playwright runner flags are separate from app configuration.
  process.env;

const reporter: ReporterDescription[] = CI
  ? [["list"], ["json", { outputFile: "test-results/summary.json" }]]
  : [["list"], ["html", { open: "never" }]];
if (BROWSER_TEST_SERVER === "build")
  reporter.push(["./src/testing/browser/yjs-reporter.ts"]);

export default defineConfig({
  expect: { timeout: 15_000 },
  // Mutating specs share seeded records within a server. Shard at file scope.
  fullyParallel: false,
  maxFailures: CI ? 0 : 1,
  // A test with the tag `@computer` or `@phone` runs in that project only.
  projects: [
    {
      grepInvert: /@phone/,
      name: "desktop-chromium",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      grepInvert: /@computer/,
      name: "mobile-webkit",
      use: { ...devices["iPhone 13"] },
    },
  ],
  reporter,
  testDir: "./src",
  testMatch: "**/*.browser.spec.ts",
  timeout: 120_000,
  use: {
    baseURL: "http://127.0.0.1:3100",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "pnpm exec jiti src/testing/browser/server.ts",
    gracefulShutdown: { signal: "SIGTERM", timeout: 30_000 },
    reuseExistingServer: false,
    timeout: 240_000,
    // This route returns 401 without a session and also compiles the shared API.
    url: "http://127.0.0.1:3100/api/trpc/tree.getChildrenPaginated",
  },
  workers: 1,
});

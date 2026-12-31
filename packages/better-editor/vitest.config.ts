import { playwright } from "@vitest/browser-playwright";
import { configDefaults, defineConfig } from "vitest/config";

const keys = "src/**/*.keys.spec.ts";

export default defineConfig({
  oxc: { jsx: { runtime: "automatic" } },
  test: {
    projects: [
      {
        test: {
          exclude: [...configDefaults.exclude, keys],
          include: ["src/**/*.spec.{ts,tsx}"],
          name: "unit",
        },
      },
      {
        // Look for the packages at each start. With an old list, Vite finds a new one
        // while the tests run, and loads the page again.
        optimizeDeps: { force: true },
        // Real keys in a real browser, without a server.
        test: {
          browser: {
            enabled: true,
            headless: true,
            instances: [{ browser: "chromium" }, { browser: "webkit" }],
            provider: playwright(),
            screenshotFailures: false,
          },
          include: [keys],
          name: "keys",
        },
      },
    ],
  },
});

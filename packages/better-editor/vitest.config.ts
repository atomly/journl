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

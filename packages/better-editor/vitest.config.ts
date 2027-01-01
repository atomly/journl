import { playwright } from "@vitest/browser-playwright";
import { devices } from "playwright";
import { configDefaults, defineConfig } from "vitest/config";

const keys = "src/**/*.keys.spec.ts";

/** On a phone, ProseMirror lets the browser handle Enter and then undoes that. */
const phoneKeys = ["src/engine/{cursor-after-focus,leave-quote}.keys.spec.ts"];

/** A browser that says it is this phone. */
function phone(name: "iPhone 15" | "Pixel 7") {
  const { defaultBrowserType: browser, ...contextOptions } = devices[name];
  if (browser === "firefox") throw new Error(`${name} has no such browser`);
  return { browser, name, provider: playwright({ contextOptions }) };
}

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
      {
        optimizeDeps: { force: true },
        test: {
          browser: {
            enabled: true,
            headless: true,
            instances: [phone("iPhone 15"), phone("Pixel 7")],
            provider: playwright(),
            screenshotFailures: false,
          },
          include: phoneKeys,
          name: "keys-phone",
        },
      },
    ],
  },
});

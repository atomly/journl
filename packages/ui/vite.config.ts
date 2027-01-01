/// <reference types="vitest/config" />

import path from "node:path";
import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vite";

function storyProject(
  name: string,
  tags: { exclude?: string[]; include?: string[] },
  contextOptions: { forcedColors?: "active"; reducedMotion?: "reduce" },
) {
  return {
    extends: true,
    // Look for the packages at each start. With an old list, Vite finds a new one
    // while the stories run, and loads the page again.
    optimizeDeps: { force: true },
    plugins: [
      storybookTest({
        configDir: path.join(import.meta.dirname, ".storybook"),
        tags,
      }),
    ],
    test: {
      browser: {
        enabled: true,
        headless: true,
        instances: [{ browser: "chromium" as const }],
        provider: playwright({ contextOptions }),
      },
      name,
    },
  };
}

// Used only by Storybook and its story tests; the package ships source.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  test: {
    maxWorkers: 2,
    projects: [
      storyProject("storybook", { exclude: ["forced-colors"] }, {}),
      // Stories tagged "forced-colors" run with Windows high-contrast colors.
      storyProject(
        "storybook-forced-colors",
        { include: ["forced-colors"] },
        { forcedColors: "active", reducedMotion: "reduce" },
      ),
    ],
  },
});

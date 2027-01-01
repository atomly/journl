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
        configDir: import.meta.dirname,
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

// Storybook and its story tests only. Next builds the app with Turbopack.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The app's public files, so that Vite resolves "/brand/..." in CSS and
  // prefixes it with the base path when Storybook is published in a folder.
  publicDir: path.join(import.meta.dirname, "../public"),
  resolve: {
    alias: {
      "~": path.join(import.meta.dirname, "../src"),
      "next/image": path.join(import.meta.dirname, "next-image.tsx"),
      "next/link": path.join(import.meta.dirname, "next-link.tsx"),
    },
  },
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

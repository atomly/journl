import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { defineMain } from "@storybook/react-vite/node";

/** Resolves an addon from this package in the monorepo. */
function getAbsolutePath(value: string) {
  return dirname(fileURLToPath(import.meta.resolve(`${value}/package.json`)));
}

export default defineMain({
  addons: [
    getAbsolutePath("@storybook/addon-vitest"),
    getAbsolutePath("@storybook/addon-a11y"),
    getAbsolutePath("@storybook/addon-docs"),
  ],
  framework: getAbsolutePath("@storybook/react-vite"),
  stories: ["../src/**/*.stories.tsx"],
  // Docgen needs the TypeScript compiler API, which TypeScript 7.0 does not
  // have. Remove this once TypeScript 7.1 is stable.
  typescript: { docgenSpecifier: "@typescript/typescript6" },
});

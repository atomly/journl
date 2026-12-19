// Adapted from https://better-auth-ui.com/r/base-nova/theme.json
import { createAuthPlugin } from "@better-auth-ui/core";
import { themePlugin as coreThemePlugin } from "@better-auth-ui/core/plugins/theme";
import { useRevealTheme } from "~/components/theme/use-reveal-theme";

/**
 * Theme plugin without its components. The components look it up here, so they
 * don't import the module that registers them.
 *
 * `useTheme` runs inside those components, under the `ThemeProvider` of the
 * layout that shows them. The core plugin's own `setTheme` is never used.
 */
export const themePluginBase = createAuthPlugin(coreThemePlugin.id, () => ({
  ...coreThemePlugin({ setTheme: () => {} }),
  useTheme: useRevealTheme,
}));

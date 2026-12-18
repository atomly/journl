// Source: https://better-auth-ui.com/r/base-nova/theme.json
import { createAuthPlugin } from "@better-auth-ui/core";

import { Appearance } from "~/components/auth/theme/appearance";
import { ThemeToggleItem } from "~/components/auth/theme/theme-toggle-item";
import { type ThemePluginOptions, themePluginBase } from "./theme-plugin-base";

export type { ThemePluginOptions, UseThemeHook } from "./theme-plugin-base";

export const themePlugin = createAuthPlugin(
  themePluginBase.id,
  (options: ThemePluginOptions) => ({
    ...themePluginBase(options),
    accountCards: [Appearance],
    userMenuItems: [ThemeToggleItem],
  }),
);

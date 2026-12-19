// Adapted from https://better-auth-ui.com/r/base-nova/theme.json
import { createAuthPlugin } from "@better-auth-ui/core";

import { Appearance } from "~/components/auth/theme/appearance";
import { ThemeToggleItem } from "~/components/auth/theme/theme-toggle-item";
import { themePluginBase } from "./theme-plugin-base";

export const themePlugin = createAuthPlugin(themePluginBase.id, () => ({
  ...themePluginBase(),
  accountCards: [Appearance],
  userMenuItems: [ThemeToggleItem],
}));

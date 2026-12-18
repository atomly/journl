"use client";

// Source: https://better-auth-ui.com/r/base-nova/theme.json

import { Card, CardContent } from "@acme/ui/card";
import { Field, FieldContent, FieldLabel, FieldTitle } from "@acme/ui/field";
import { RadioGroup, RadioGroupItem } from "@acme/ui/radio-group";
import {
  ThemePreviewDark,
  ThemePreviewLight,
  useAuthPlugin,
} from "@better-auth-ui/react";
import { cn } from "cn";
import { Monitor, Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { revealTheme } from "~/components/theme/reveal-theme";
import { themePluginBase } from "~/lib/auth/theme-plugin-base";
import { SystemThemePreview } from "./system-theme-preview";

export type AppearanceProps = {
  className?: string;
};

/**
 * Renders a theme selector card with visual theme previews.
 *
 * Displays a card containing radio buttons for selecting between system, light,
 * and dark themes. Each option shows a visual preview of the theme.
 *
 * @param className - Optional additional CSS class names for the card container.
 * @returns A JSX element containing the theme selector card.
 */
export function Appearance({ className }: AppearanceProps) {
  const { useTheme, localization } = useAuthPlugin(themePluginBase);
  const { theme, setTheme, themes = [] } = useTheme();

  const [isMounted, setIsMounted] = useState(false);
  useEffect(() => {
    setIsMounted(true);
  }, []);
  const selectedTheme = isMounted ? theme : "";

  return (
    <div>
      <h2 className="mb-3 font-semibold text-sm">{localization.appearance}</h2>

      <Card className={cn(className)}>
        <CardContent>
          <Field>
            <FieldLabel>{localization.theme}</FieldLabel>

            <RadioGroup
              {...(selectedTheme !== undefined && { value: selectedTheme })}
              onValueChange={(value) => {
                const radio = document.getElementById(value);
                revealTheme(
                  () => setTheme(value),
                  radio?.closest("label") ?? radio,
                );
              }}
              className="grid grid-cols-2 gap-3 sm:grid-cols-3"
              disabled={!isMounted || !theme}
            >
              {themes.includes("system") && (
                <FieldLabel htmlFor="system">
                  <Field orientation="horizontal">
                    <FieldContent className="gap-2">
                      <div className="flex items-center justify-between gap-2">
                        <FieldTitle>
                          <Monitor className="size-4 text-muted-foreground" />

                          {localization.system}
                        </FieldTitle>

                        <RadioGroupItem value="system" id="system" />
                      </div>

                      <SystemThemePreview className="w-full" />
                    </FieldContent>
                  </Field>
                </FieldLabel>
              )}

              {themes.includes("light") && (
                <FieldLabel htmlFor="light">
                  <Field orientation="horizontal">
                    <FieldContent className="gap-2">
                      <div className="flex items-center justify-between gap-2">
                        <FieldTitle>
                          <Sun className="size-4 text-muted-foreground" />

                          {localization.light}
                        </FieldTitle>

                        <RadioGroupItem value="light" id="light" />
                      </div>

                      <ThemePreviewLight className="w-full" />
                    </FieldContent>
                  </Field>
                </FieldLabel>
              )}

              {themes.includes("dark") && (
                <FieldLabel htmlFor="dark">
                  <Field orientation="horizontal">
                    <FieldContent className="gap-2">
                      <div className="flex items-center justify-between gap-2">
                        <FieldTitle>
                          <Moon className="size-4 text-muted-foreground" />

                          {localization.dark}
                        </FieldTitle>

                        <RadioGroupItem value="dark" id="dark" />
                      </div>

                      <ThemePreviewDark className="w-full" />
                    </FieldContent>
                  </Field>
                </FieldLabel>
              )}
            </RadioGroup>
          </Field>
        </CardContent>
      </Card>
    </div>
  );
}

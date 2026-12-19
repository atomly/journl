"use client";

import { Moon, Sun } from "lucide-react";
import { useRevealTheme } from "~/components/theme/use-reveal-theme";

export function MarketingThemeToggle() {
  const { setTheme } = useRevealTheme();

  return (
    <button
      aria-label="Toggle color theme"
      className="btn marketing-theme-toggle"
      type="button"
      onClick={(event) => {
        const next = document.documentElement.classList.contains("dark")
          ? "light"
          : "dark";
        setTheme(next, event.currentTarget);
      }}
    >
      <Moon aria-hidden="true" className="size-4 dark:hidden" />
      <Sun aria-hidden="true" className="hidden size-4 dark:block" />
    </button>
  );
}

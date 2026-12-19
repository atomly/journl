import { useTheme } from "next-themes";
import { revealTheme } from "./reveal-theme";

/** The current theme, and a setter that reveals the new one from a control. */
export function useRevealTheme() {
  const { setTheme, theme, themes } = useTheme();
  return {
    setTheme: (next: string, control: Element | null) =>
      revealTheme(() => setTheme(next), control),
    theme,
    themes,
  };
}

import type { CSSProperties } from "react";

export const editorColors = [
  "default",
  "gray",
  "brown",
  "red",
  "orange",
  "yellow",
  "green",
  "blue",
  "purple",
  "pink",
];

export const colorKinds = [
  { label: "Text color", name: "textColor", shortLabel: "Text" },
  { label: "Highlight", name: "backgroundColor", shortLabel: "Highlight" },
] as const;

export type ColorKind = (typeof colorKinds)[number]["name"];

/** A letter "A" drawn this way shows what the color looks like in a note. */
export function colorSample(name: ColorKind, color: string): CSSProperties {
  return name === "textColor"
    ? { color: `var(--better-editor-text-${color},var(--foreground))` }
    : {
        backgroundColor: `var(--better-editor-background-${color},transparent)`,
        color: `var(--better-editor-text-${color},var(--foreground))`,
      };
}

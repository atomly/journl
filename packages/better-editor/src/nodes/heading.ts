/// <reference path="./icons.d.ts" />
import chevronRight from "@lucide/icons/icons/chevron-right";
import heading1 from "@lucide/icons/icons/heading-1";
import heading2 from "@lucide/icons/icons/heading-2";
import heading3 from "@lucide/icons/icons/heading-3";
import heading4 from "@lucide/icons/icons/heading-4";
import heading5 from "@lucide/icons/icons/heading-5";
import heading6 from "@lucide/icons/icons/heading-6";
import { defineBlock } from "../spec/block";
import { blockProps } from "./properties";

const levels = [
  { icon: heading1, level: 1 },
  { icon: heading2, level: 2 },
  { icon: heading3, level: 3 },
  { icon: heading4, level: 4 },
  { icon: heading5, level: 5 },
  { icon: heading6, level: 6 },
] as const;
/** Deeper levels only show up while typing, to keep the first list short. */
const onlyWhenTyped = (level: number) => level > 3;

export const heading = defineBlock("heading", {
  collapsible: ({ isToggleable = false }) => isToggleable,
  content: "inline",
  menu: [
    ...levels.map(({ icon, level }) => ({
      group: "Text",
      icon,
      keywords: [`h${level}`, "title"],
      onlyWhenTyped: onlyWhenTyped(level),
      props: { isToggleable: false, level },
      shortcut: "#".repeat(level),
      title: `Heading ${level}`,
    })),
    ...levels.map(({ level }) => ({
      group: "Toggles",
      icon: chevronRight,
      keywords: [`h${level}`, "collapse", "title"],
      onlyWhenTyped: onlyWhenTyped(level),
      props: { isToggleable: true, level },
      shortcut: `${"#".repeat(level)}>`,
      title: `Toggle heading ${level}`,
    })),
  ],
  optionalProps: true,
  outline: ({ level = 1 }) => level,
  placeholder: ({ isToggleable, level = 1 }) =>
    `${isToggleable ? "Toggle heading" : "Heading"} ${level}`,
  props: blockProps.heading,
});

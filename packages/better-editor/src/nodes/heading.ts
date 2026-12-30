import { defineBlock } from "../spec/block";
import {
  chevronRight,
  heading1,
  heading2,
  heading3,
  heading4,
  heading5,
  heading6,
} from "./icons";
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
  html: {
    read: {
      matches: "h1, h2, h3, h4, h5, h6",
      props: ({ tagName }) => ({
        level: levels.find(({ level }) => tagName === `H${level}`)?.level,
      }),
    },
    write: ({ props: { level = 1 }, text }) => `<h${level}>${text}</h${level}>`,
  },
  keys: ({ isToggleable }, { open }) =>
    isToggleable
      ? {
          emptyLastLineInside: "leave",
          enterAtEnd: open ? "text inside" : "text below",
        }
      : { enterAtEnd: "text" },
  markdown: {
    read: (node, { inline }) =>
      node.type === "heading"
        ? {
            content: inline(node.children),
            props: { level: node.depth },
            type: "heading",
          }
        : undefined,
    write: ({ props: { level = 1 }, text }) => `${"#".repeat(level)} ${text}`,
  },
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

import { defineBlock } from "../spec/block";
import { minus } from "./icons";
import { blockProps } from "./properties";

export const divider = defineBlock("divider", {
  content: "none",
  fallback: () => ({ text: "---" }),
  html: { write: () => "<hr>" },
  markdown: {
    read: ({ type }) =>
      type === "thematicBreak" ? { type: "divider" } : undefined,
  },
  menu: [
    {
      group: "Structure",
      icon: minus,
      keywords: ["horizontal", "rule"],
      shortcut: "---",
      title: "Divider",
    },
  ],
  optionalProps: true,
  props: blockProps.divider,
});

/// <reference path="./icons.d.ts" />
import minus from "@lucide/icons/icons/minus";
import { defineBlock } from "../spec/block";
import { blockProps } from "./properties";

export const divider = defineBlock("divider", {
  content: "none",
  fallback: () => ({ text: "---" }),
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

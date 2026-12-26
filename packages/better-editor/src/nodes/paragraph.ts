/// <reference path="./icons.d.ts" />
import type from "@lucide/icons/icons/type";
import { defineBlock } from "../spec/block";
import { blockProps } from "./properties";

export const paragraph = defineBlock("paragraph", {
  content: "inline",
  default: true,
  menu: [
    {
      group: "Text",
      icon: type,
      keywords: ["paragraph", "plain"],
      title: "Text",
    },
  ],
  optionalProps: true,
  placeholder: "Type text",
  props: blockProps.paragraph,
});

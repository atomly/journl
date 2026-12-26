/// <reference path="./icons.d.ts" />
import code from "@lucide/icons/icons/code";
import { defineBlock } from "../spec/block";
import { blockProps } from "./properties";

export const codeBlock = defineBlock("codeBlock", {
  content: "text",
  menu: [
    {
      group: "Structure",
      icon: code,
      keywords: ["source", "codeblock"],
      props: { language: "auto" },
      shortcut: "```",
      title: "Code",
    },
  ],
  optionalProps: true,
  placeholder: "Code",
  props: blockProps.codeBlock,
});

import { defineBlock } from "../spec/block";
import { code } from "./icons";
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

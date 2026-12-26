import { defineBlock } from "../spec/block";
import { codeFence } from "../spec/formats";
import { code } from "./icons";
import { blockProps } from "./properties";

export const codeBlock = defineBlock("codeBlock", {
  content: "text",
  html: { read: { matches: "pre" } },
  markdown: {
    read: (node) =>
      node.type === "code"
        ? {
            content: node.value,
            props: { language: node.lang || "auto" },
            type: "codeBlock",
          }
        : undefined,
    write: ({ props, text }) => codeFence(text, props.language),
  },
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

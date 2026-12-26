import { defineBlock } from "../spec/block";
import { text } from "./icons";
import { blockProps } from "./properties";

export const paragraph = defineBlock("paragraph", {
  content: "inline",
  default: true,
  menu: [
    {
      group: "Text",
      icon: text,
      keywords: ["paragraph", "plain"],
      title: "Text",
    },
  ],
  optionalProps: true,
  placeholder: "Type text",
  props: blockProps.paragraph,
});

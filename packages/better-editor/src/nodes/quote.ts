import { defineBlock } from "../spec/block";
import { quoteIcon } from "./icons";
import { blockProps } from "./properties";

export const quote = defineBlock("quote", {
  content: "inline",
  menu: [
    {
      group: "Text",
      icon: quoteIcon,
      keywords: ["blockquote"],
      shortcut: ">",
      title: "Quote",
    },
  ],
  optionalProps: true,
  placeholder: "Quote",
  props: blockProps.quote,
});

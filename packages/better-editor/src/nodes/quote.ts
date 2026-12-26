/// <reference path="./icons.d.ts" />
import quoteIcon from "@lucide/icons/icons/quote";
import { defineBlock } from "../spec/block";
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

/// <reference path="./icons.d.ts" />
import messageSquareText from "@lucide/icons/icons/message-square-text";
import { defineBlock } from "../spec/block";
import { blockProps } from "./properties";

/** Text that stands out from the rest, such as a note or a tip. */
export const callout = defineBlock("callout", {
  content: "inline",
  menu: [
    {
      group: "Text",
      icon: messageSquareText,
      keywords: ["note", "tip", "info", "box"],
      title: "Callout",
    },
  ],
  optionalProps: true,
  placeholder: "Callout",
  props: blockProps.callout,
});

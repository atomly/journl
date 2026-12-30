import { defineBlock } from "../spec/block";
import { prefixLines } from "../spec/formats";
import { messageSquareText } from "./icons";
import { blockProps } from "./properties";

/** Text that stands out from the rest, such as a note or a tip. */
export const callout = defineBlock("callout", {
  content: "inline",
  html: { write: ({ text }) => `<aside>${text}</aside>` },
  keys: { backspaceAtStart: "become text", enterAtEnd: "text below" },
  // GitHub's syntax for a callout. Other readers show it as a quote.
  markdown: {
    read: (node, { body }) =>
      node.type === "alert"
        ? { ...body(node.children), type: "callout" }
        : undefined,
    wrapsChildren: true,
    write: ({ text }) => prefixLines(`[!NOTE]\n${text}`, "> "),
  },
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

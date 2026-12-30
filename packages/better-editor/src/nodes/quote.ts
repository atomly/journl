import { defineBlock } from "../spec/block";
import { prefixLines } from "../spec/formats";
import { quoteIcon } from "./icons";
import { blockProps } from "./properties";

export const quote = defineBlock("quote", {
  content: "inline",
  html: {
    read: { matches: "blockquote" },
    write: ({ text }) => `<blockquote>${text}</blockquote>`,
  },
  keys: { enterWhenEmpty: "leave" },
  markdown: {
    // One quote for each paragraph. Other blocks in it stay what they are.
    read: (node, { blocks }) =>
      node.type === "blockquote"
        ? blocks(node.children).map((block) =>
            block.type === "paragraph" ? { ...block, type: "quote" } : block,
          )
        : undefined,
    write: ({ text }) => prefixLines(text, "> "),
  },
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

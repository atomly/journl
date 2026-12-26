import { defineBlock } from "../spec/block";
import { blockProps } from "./properties";

/** Lists the headings of its document. The list itself is never stored. */
export const tableOfContents = defineBlock("tableOfContents", {
  content: "none",
  fallback: () => ({ text: "Table of contents" }),
  optionalProps: true,
  props: blockProps.tableOfContents,
});

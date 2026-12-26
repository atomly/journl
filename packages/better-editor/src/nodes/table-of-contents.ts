/// <reference path="./icons.d.ts" />
import listTree from "@lucide/icons/icons/list-tree";
import { defineBlock } from "../spec/block";
import { blockProps } from "./properties";

/** Lists the headings of its document. The list itself is never stored. */
export const tableOfContents = defineBlock("tableOfContents", {
  content: "none",
  fallback: () => ({ text: "Table of contents" }),
  menu: [
    {
      group: "Structure",
      icon: listTree,
      keywords: ["outline", "toc", "index"],
      title: "Table of contents",
    },
  ],
  optionalProps: true,
  props: blockProps.tableOfContents,
});

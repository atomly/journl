/// <reference path="./icons.d.ts" />
import grid from "@lucide/icons/icons/table";
import { defineBlock } from "../spec/block";
import { blockProps } from "./properties";

export const table = defineBlock("table", {
  content: "table",
  menu: [
    {
      group: "Structure",
      icon: grid,
      keywords: ["grid", "rows", "columns"],
      title: "Table",
    },
  ],
  optionalProps: true,
  props: blockProps.table,
});

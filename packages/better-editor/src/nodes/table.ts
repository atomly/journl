import { defineBlock } from "../spec/block";
import { grid } from "./icons";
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

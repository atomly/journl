import { defineBlock } from "../spec/block";
import { blockProps } from "./properties";

export const table = defineBlock("table", {
  content: "table",
  optionalProps: true,
  props: blockProps.table,
});

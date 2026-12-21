import { defineBlock } from "../spec/block";
import { blockProps } from "./properties";

export const quote = defineBlock("quote", {
  content: "inline",
  optionalProps: true,
  props: blockProps.quote,
});

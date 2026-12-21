import { defineBlock } from "../spec/block";
import { blockProps } from "./properties";

export const paragraph = defineBlock("paragraph", {
  content: "inline",
  default: true,
  optionalProps: true,
  props: blockProps.paragraph,
});

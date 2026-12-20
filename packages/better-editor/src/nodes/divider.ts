import { defineBlock } from "../spec/block";
import { blockProps } from "./properties";

export const divider = defineBlock("divider", {
  content: "none",
  fallback: () => ({ text: "---" }),
  optionalProps: true,
  props: blockProps.divider,
});

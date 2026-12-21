import { defineBlock } from "../spec/block";
import { blockProps } from "./properties";

export const codeBlock = defineBlock("codeBlock", {
  content: "text",
  optionalProps: true,
  props: blockProps.codeBlock,
});

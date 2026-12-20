import { defineBlock } from "../spec/block";
import { blockProps } from "./properties";

export const heading = defineBlock("heading", {
  content: "inline",
  optionalProps: true,
  props: blockProps.heading,
});

import { defineBlock } from "../spec/block";
import { blockProps } from "./properties";

/** Text that stands out from the rest, such as a note or a tip. */
export const callout = defineBlock("callout", {
  content: "inline",
  optionalProps: true,
  props: blockProps.callout,
});

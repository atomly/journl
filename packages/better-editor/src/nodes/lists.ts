import { defineBlock } from "../spec/block";
import { blockProps } from "./properties";

export const bulletListItem = defineBlock("bulletListItem", {
  content: "inline",
  optionalProps: true,
  props: blockProps.bulletListItem,
});
export const numberedListItem = defineBlock("numberedListItem", {
  content: "inline",
  optionalProps: true,
  props: blockProps.numberedListItem,
});
export const checkListItem = defineBlock("checkListItem", {
  content: "inline",
  optionalProps: true,
  props: blockProps.checkListItem,
});
export const toggleListItem = defineBlock("toggleListItem", {
  content: "inline",
  optionalProps: true,
  props: blockProps.toggleListItem,
});

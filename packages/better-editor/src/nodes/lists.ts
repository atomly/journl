/// <reference path="./icons.d.ts" />
import chevronRight from "@lucide/icons/icons/chevron-right";
import list from "@lucide/icons/icons/list";
import listOrdered from "@lucide/icons/icons/list-ordered";
import listTodo from "@lucide/icons/icons/list-todo";
import { defineBlock } from "../spec/block";
import { blockProps } from "./properties";

export const bulletListItem = defineBlock("bulletListItem", {
  content: "inline",
  menu: [
    {
      group: "Lists",
      icon: list,
      keywords: ["unordered"],
      shortcut: "-",
      title: "Bullet list",
    },
  ],
  optionalProps: true,
  placeholder: "List item",
  props: blockProps.bulletListItem,
});
export const numberedListItem = defineBlock("numberedListItem", {
  content: "inline",
  menu: [
    {
      group: "Lists",
      icon: listOrdered,
      keywords: ["ordered"],
      shortcut: "1.",
      title: "Numbered list",
    },
  ],
  optionalProps: true,
  placeholder: "List item",
  props: blockProps.numberedListItem,
});
export const checkListItem = defineBlock("checkListItem", {
  content: "inline",
  menu: [
    {
      group: "Lists",
      icon: listTodo,
      keywords: ["todo", "task"],
      props: { checked: false },
      shortcut: "[]",
      title: "Checklist",
    },
  ],
  optionalProps: true,
  placeholder: "List item",
  props: blockProps.checkListItem,
});
export const toggleListItem = defineBlock("toggleListItem", {
  collapsible: () => true,
  content: "inline",
  menu: [
    {
      group: "Toggles",
      icon: chevronRight,
      keywords: ["collapse"],
      title: "Toggle list",
    },
  ],
  optionalProps: true,
  placeholder: "List item",
  props: blockProps.toggleListItem,
});

import type { ListItem } from "mdast";
import { defineBlock } from "../spec/block";
import { chevronRight, list, listOrdered, listTodo } from "./icons";
import { blockProps } from "./properties";

/** Whether it has a checkbox, such as `- [x] Done`. */
const isTask = ({ checked }: ListItem) => typeof checked === "boolean";

/** An item can say its own number. Without one, only the first says it. */
function numbering(item: Element) {
  const own = Number.parseInt(item.getAttribute("value") ?? "", 10);
  if (!Number.isNaN(own)) return { restart: true, start: own };
  if (item.previousElementSibling) return {};
  const list = item.parentElement?.getAttribute("start");
  const start = Number.parseInt(list ?? "1", 10);
  return Number.isNaN(start) ? {} : { start };
}

export const bulletListItem = defineBlock("bulletListItem", {
  content: "inline",
  html: { read: { matches: "ul > li" } },
  keys: { backspaceAtStart: "move out", enterWhenEmpty: "leave" },
  list: {},
  markdown: {
    read: (node, { body }) =>
      node.type === "listItem" && !node.ordered && !isTask(node)
        ? { ...body(node.children), type: "bulletListItem" }
        : undefined,
  },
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
  html: { read: { matches: "ol > li", props: numbering } },
  keys: {
    backspaceAtStart: "become text",
    enterWhenEmpty: "leave",
    notCopied: ["start", "restart"],
  },
  list: {
    ordered: true,
    restarts: ({ restart = false }) => restart,
    start: ({ start }) => start,
  },
  markdown: {
    read: (node, { body }) =>
      node.type === "listItem" && node.ordered && !isTask(node)
        ? {
            ...body(node.children),
            ...(node.start === undefined
              ? {}
              : { props: { start: node.start } }),
            type: "numberedListItem",
          }
        : undefined,
  },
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
  html: {
    write: ({ props, text }) =>
      `<input type="checkbox" disabled${props.checked ? " checked" : ""}> ${text}`,
  },
  keys: ({ checked }) => ({
    backspaceAtStart: "move out",
    enterWhenEmpty: "leave",
    modEnter: { checked: !checked },
    notCopied: ["checked"],
  }),
  list: {},
  markdown: {
    read: (node, { body }) =>
      node.type === "listItem" && isTask(node)
        ? {
            ...body(node.children),
            props: { checked: node.checked === true },
            type: "checkListItem",
          }
        : undefined,
    write: ({ props, text }) => `[${props.checked ? "x" : " "}] ${text}`,
  },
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
  keys: { backspaceAtStart: "move out", enterWhenEmpty: "leave" },
  list: {},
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

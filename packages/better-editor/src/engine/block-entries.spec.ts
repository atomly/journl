import { expect, expectTypeOf, test } from "vitest";
import { z } from "zod/v4";
import { heading } from "../nodes/heading";
import { bulletListItem, toggleListItem } from "../nodes/lists";
import { paragraph } from "../nodes/paragraph";
import { quote } from "../nodes/quote";
import { defineBlock } from "../spec/block";
import { compose } from "../spec/compose";
import { blockEntries, entryOf } from "./block-entries";

const step = defineBlock("step", {
  content: "inline",
  menu: [
    { group: "Recipe", props: { minutes: 5 }, title: "Quick step" },
    { group: "Recipe", props: { minutes: 60 }, title: "Long step" },
  ],
  props: z.strictObject({ minutes: z.number() }),
});
const hidden = defineBlock("hidden", {
  content: "inline",
  props: z.strictObject({}),
});
const definition = compose(
  paragraph,
  heading,
  quote,
  bulletListItem,
  toggleListItem,
  step,
  hidden,
);

test("menus offer what the definition says, group by group", () => {
  expect(blockEntries(definition).map((entry) => entry.title)).toEqual([
    "Text",
    ...[1, 2, 3, 4, 5, 6].map((level) => `Heading ${level}`),
    "Quote",
    "Bullet list",
    "Toggle list",
    ...[1, 2, 3, 4, 5, 6].map((level) => `Toggle heading ${level}`),
    "Quick step",
    "Long step",
  ]);
});

test.each([
  ["heading", { isToggleable: true, level: 3 }, "Toggle heading 3"],
  ["heading", { isToggleable: true }, "Toggle heading 1"],
  ["heading", { level: 2 }, "Heading 2"],
  ["heading", null, "Heading 1"],
  ["step", { minutes: 60 }, "Long step"],
  ["hidden", null, undefined],
])("a %s with %o is called %s", (type, props, title) => {
  expect(entryOf(definition, type, props)?.title).toBe(title);
});

test("the properties of an entry have to fit the block", () => {
  defineBlock("step", {
    content: "inline",
    // @ts-expect-error A step has no level.
    menu: [{ group: "Recipe", props: { level: 1 }, title: "Step" }],
    props: z.strictObject({ minutes: z.number() }),
  });
  expectTypeOf(step.name).toEqualTypeOf<"step">();
});

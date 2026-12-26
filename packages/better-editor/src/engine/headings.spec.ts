// @vitest-environment jsdom

import { expect, test } from "vitest";
import { z } from "zod/v4";
import { paragraph } from "../nodes/paragraph";
import { defineBlock } from "../spec/block";
import { compose } from "../spec/compose";
import { createEditor } from "./editor";
import { documentHeadings } from "./headings";
import { isCollapsed, toggleCollapsed } from "./toggle";

const chapter = defineBlock("chapter", {
  collapsible: ({ folds }) => folds,
  content: "inline",
  outline: ({ level }) => level,
  props: z.strictObject({ folds: z.boolean(), level: z.number() }),
});

test("an app's own block can be a heading and a toggle", () => {
  const editor = createEditor({
    definition: compose(paragraph, chapter),
    element: document.createElement("div"),
    initialBlocks: [
      {
        children: [{ content: "Inside", id: "inside", type: "paragraph" }],
        content: "One",
        id: "one",
        props: { folds: true, level: 1 },
        type: "chapter",
      },
      {
        content: "Two",
        id: "two",
        props: { folds: false, level: 2 },
        type: "chapter",
      },
    ],
  });
  expect(documentHeadings(editor.state.doc)).toEqual([
    { id: "one", level: 1, text: "One" },
    { id: "two", level: 2, text: "Two" },
  ]);
  expect(toggleCollapsed(editor.state, "two")).toBeNull();
  const fold = toggleCollapsed(editor.state, "one");
  if (!fold) throw new Error("The chapter is not a toggle");
  editor.view.dispatch(fold);
  expect(isCollapsed(editor.state, "one")).toBe(true);
  editor.destroy();
});

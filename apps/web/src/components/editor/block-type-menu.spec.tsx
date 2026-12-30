// @vitest-environment jsdom
import { createEditor } from "@acme/better-editor/engine/editor";
import { paragraph } from "@acme/better-editor/nodes/paragraph";
import { quote } from "@acme/better-editor/nodes/quote";
import { compose } from "@acme/better-editor/spec/compose";
import { blockTypes } from "@acme/better-editor/ui/block-types";
import type { DocumentBlock } from "@acme/document";
import { journlDocument } from "@acme/document/definition";
import { expect, test } from "vitest";

function types(...blocks: DocumentBlock[]) {
  const editor = createEditor({
    definition: journlDocument,
    element: document.createElement("div"),
    extensions: [],
    initialBlocks: blocks,
  });
  editor.commands.selectAll();
  const { choices, current } = blockTypes(editor.state);
  editor.destroy();
  return {
    choices: choices.map(({ title }) => title),
    current: current?.title,
  };
}

const text: DocumentBlock = { content: "One", id: "a", type: "paragraph" };
const heading: DocumentBlock = {
  content: "Two",
  id: "b",
  props: { level: 4 },
  type: "heading",
};

test("the current type names the level and kind of a heading", () => {
  expect(types(text).current).toBe("Text");
  expect(types(heading).current).toBe("Heading 4");
  expect(
    types({ ...heading, props: { isToggleable: true, level: 2 } }).current,
  ).toBe("Toggle heading 2");
});

test("several blocks share a current type only when they all have it", () => {
  expect(types(text, { ...text, id: "c" }).current).toBe("Text");
  expect(types(text, heading).current).toBeUndefined();
});

test("a note offers only the types that it knows", () => {
  const editor = createEditor({
    definition: compose(paragraph, quote),
    element: document.createElement("div"),
    extensions: [],
    initialBlocks: [{ content: "One", id: "a", type: "paragraph" }],
  });
  const { choices } = blockTypes(editor.state);
  editor.destroy();
  expect(choices.map(({ title }) => title)).toEqual(["Text", "Quote"]);
});

test("text cannot turn into a block without text", () => {
  const { choices } = types(text);
  expect(choices).toContain("Quote");
  expect(choices).not.toContain("Table");
});

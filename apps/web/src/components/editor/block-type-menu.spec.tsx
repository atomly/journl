// @vitest-environment jsdom
import { createEditor } from "@acme/better-editor/engine/editor";
import type { DocumentBlock } from "@acme/document";
import { journlDocument } from "@acme/document/definition";
import { expect, test } from "vitest";
import { blockTypes } from "./block-type-menu";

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

test("text cannot turn into a block without text", () => {
  const { choices } = types(text);
  expect(choices).toContain("Quote");
  expect(choices).not.toContain("Table");
});

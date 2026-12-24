// @vitest-environment jsdom

import type { Editor } from "@tiptap/core";
import { afterEach, expect, test } from "vitest";
import { fromTiptapDocument } from "../serialization/tiptap";
import { testDocument } from "../testing/contract";
import { selectBlocks } from "./block-selection";
import { duplicateSelectedBlock, selectedBlocks } from "./commands";
import { createEditor } from "./editor";
import {
  canSetBlockProperties,
  moveSelectedBlock,
  removeSelectedBlock,
  setBlockProperties,
} from "./writing";

const editors: Editor[] = [];
afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

/** Four paragraphs, with the two in the middle selected. */
function setup() {
  const editor = createEditor({
    definition: testDocument,
    element: document.createElement("div"),
    extensions: [],
    initialBlocks: ["a", "b", "c", "d"].map((id) => ({
      content: id,
      id,
      type: "paragraph" as const,
    })),
  });
  editors.push(editor);
  editor.view.setProps({ handleScrollToSelection: () => true });
  editor.view.dispatch(selectBlocks(editor.state, "b", "c"));
  return {
    blocks: () => fromTiptapDocument(testDocument, editor.state.doc),
    editor,
    selected: () => selectedBlocks(editor.state).map(({ id }) => id),
    text: () => editor.state.doc.children.map((block) => block.textContent),
  };
}

test("selected blocks move together and stay selected", () => {
  const f = setup();
  const move = (direction: -1 | 1) => {
    const tr = moveSelectedBlock(f.editor.state, direction);
    if (tr) f.editor.view.dispatch(tr);
    return f.text().join("");
  };
  expect(move(1)).toBe("adbc");
  expect(f.selected()).toEqual(["b", "c"]);
  expect(moveSelectedBlock(f.editor.state, 1)).toBeNull();
  expect(move(-1)).toBe("abcd");
  expect(move(-1)).toBe("bcad");
  expect(moveSelectedBlock(f.editor.state, -1)).toBeNull();
  expect(f.selected()).toEqual(["b", "c"]);
});

test("selected blocks are copied below them, and the copies are selected", () => {
  const f = setup();
  let id = 0;
  const tr = duplicateSelectedBlock(f.editor.state, () => `copy-${++id}`);
  if (tr) f.editor.view.dispatch(tr);
  expect(f.text().join("")).toBe("abcbcd");
  expect(f.selected()).toEqual(["copy-1", "copy-2"]);
});

test("a color and a removal apply to every selected block", () => {
  const f = setup();
  const color = (value: string | undefined) => {
    const tr = setBlockProperties(f.editor.state, { textColor: value });
    if (tr) f.editor.view.dispatch(tr);
    return f.blocks().map(({ props }) => props);
  };
  expect(canSetBlockProperties(f.editor.state, { textColor: "red" })).toBe(
    true,
  );
  expect(canSetBlockProperties(f.editor.state, { level: 2 })).toBe(false);
  expect(color("red")[1]).toEqual({ textColor: "red" });
  expect(color("red")[2]).toEqual({ textColor: "red" });
  expect(color(undefined)[1] ?? {}).toEqual({});
  expect(f.selected()).toEqual(["b", "c"]);
  const tr = removeSelectedBlock(f.editor.state, () => "new");
  if (tr) f.editor.view.dispatch(tr);
  expect(f.text().join("")).toBe("ad");
});

test("a property skips the blocks that cannot have it", () => {
  const editor = createEditor({
    definition: testDocument,
    element: document.createElement("div"),
    extensions: [],
    initialBlocks: [
      { content: "Text", id: "text", type: "paragraph" },
      { id: "line", type: "divider" },
      { content: "Quote", id: "quote", type: "quote" },
      { content: "More", id: "more", type: "paragraph" },
    ],
  });
  editors.push(editor);
  editor.view.dispatch(selectBlocks(editor.state, "text", "more"));
  const tr = setBlockProperties(editor.state, { textAlignment: "center" });
  if (tr) editor.view.dispatch(tr);
  expect(
    fromTiptapDocument(testDocument, editor.state.doc).map(
      ({ props }) => props ?? {},
    ),
  ).toEqual([{ textAlignment: "center" }, {}, {}, { textAlignment: "center" }]);

  editor.view.dispatch(selectBlocks(editor.state, "line", "quote"));
  expect(
    setBlockProperties(editor.state, { textAlignment: "center" }),
  ).toBeNull();
});

// @vitest-environment jsdom

import type { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { afterEach, expect, test } from "vitest";
import { fromTiptapDocument } from "../serialization/tiptap";
import { type DocumentBlock, testDocument } from "../testing/contract";
import { blockPresentationExtensions } from "../ui/block-presentation";
import { blockSelectionExtension, selectBlocks } from "./block-selection";
import { selectedBlocks } from "./commands";
import { createDocumentEditor } from "./editor";
import { blockAt } from "./identity";

const paragraph = (id: string, children?: DocumentBlock[]): DocumentBlock => ({
  content: id,
  id,
  type: "paragraph",
  ...(children ? { children } : {}),
});
const editors: Editor[] = [];
afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

function setup() {
  const editor = createDocumentEditor({
    definition: testDocument,
    element: document.createElement("div"),
    extensions: [...blockPresentationExtensions(), blockSelectionExtension],
    initialBlocks: [
      paragraph("a", [paragraph("a1"), paragraph("a2", [paragraph("a2x")])]),
      paragraph("b"),
      paragraph("c", [paragraph("c1")]),
    ],
  });
  editors.push(editor);
  editor.view.setProps({ handleScrollToSelection: () => true });
  return {
    editor,
    highlighted: () =>
      [
        ...editor.view.dom.querySelectorAll<HTMLElement>(
          "[data-block-selected]",
        ),
      ].map((block) => block.dataset.blockId),
    press: (key: string) =>
      editor.view.dom.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key }),
      ),
    select: (from: string, to: string) => {
      editor.view.dispatch(selectBlocks(editor.state, from, to));
      return selectedBlocks(editor.state).map((block) => block.id);
    },
  };
}

test("blocks are selected and highlighted with everything inside them", () => {
  const f = setup();
  expect(f.select("a", "b")).toEqual(["a", "b"]);
  expect(f.highlighted()).toEqual(["a", "a1", "a2", "a2x", "b"]);
  expect(f.select("b", "a")).toEqual(["a", "b"]);
  expect(f.select("a2", "a2")).toEqual(["a2"]);
  expect(f.highlighted()).toEqual(["a2", "a2x"]);
});

test("a selection across depths uses the nearest shared level", () => {
  const f = setup();
  expect(f.select("a1", "a2x")).toEqual(["a1", "a2"]);
  expect(f.select("a2x", "b")).toEqual(["a", "b"]);
  expect(f.select("a1", "c1")).toEqual(["a", "b", "c"]);
});

test("Escape leaves a cursor in the first selected block", () => {
  const f = setup();
  f.select("b", "c");
  f.press("Escape");
  expect(f.highlighted()).toEqual([]);
  expect(f.editor.state.selection).toBeInstanceOf(TextSelection);
  expect(f.editor.state.selection.$head.parent.textContent).toBe("b");
});

test("the arrow keys and Enter leave a cursor at either end", () => {
  const f = setup();
  const cursor = () => {
    const { $head, empty } = f.editor.state.selection;
    return empty && [$head.parent.textContent, $head.parentOffset];
  };
  f.select("a", "c");
  f.press("ArrowUp");
  expect(cursor()).toEqual(["a", 0]);
  for (const key of ["ArrowDown", "Enter"]) {
    f.select("a", "c");
    f.press(key);
    expect(cursor()).toEqual(["c", 1]);
  }
  expect(f.editor.state.doc.childCount).toBe(3);
});

test("Backspace removes the selected blocks and leaves a readable note", () => {
  const f = setup();
  const ids = () =>
    fromTiptapDocument(testDocument, f.editor.state.doc).map(({ id }) => id);
  f.select("a1", "a2");
  f.press("Backspace");
  expect(ids()).toEqual(["a", "b", "c"]);
  expect(f.editor.state.doc.firstChild?.childCount).toBe(1);
  f.select("a", "b");
  f.press("Backspace");
  expect(ids()).toEqual(["c"]);
  f.select("c", "c");
  f.press("Backspace");
  expect(ids()).toHaveLength(1);
  expect(f.editor.isEmpty).toBe(true);
});

test("blocks that someone else removes leave a cursor nearby", () => {
  const f = setup();
  f.select("b", "b");
  const { pos, node } = blockAt(f.editor.state.doc, "b");
  f.editor.view.dispatch(f.editor.state.tr.delete(pos, pos + node.nodeSize));
  expect(f.editor.state.selection).toBeInstanceOf(TextSelection);
});

test("a removed selection comes back with undo", () => {
  const f = setup();
  f.select("a", "b");
  f.press("Backspace");
  f.editor.commands.undo();
  expect(f.highlighted()).toEqual(["a", "a1", "a2", "a2x", "b"]);
});

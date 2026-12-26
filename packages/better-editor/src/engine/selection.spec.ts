// @vitest-environment jsdom

import { GapCursor } from "@tiptap/pm/gapcursor";
import { TextSelection } from "@tiptap/pm/state";
import { expect, test } from "vitest";
import { parseBlock, testDocument } from "../testing/contract";
import {
  applyAcceptedOperations,
  indentBlock,
  selectedBlocks,
} from "./commands";
import { createEditor } from "./editor";
import { blockAt } from "./identity";
import { moveSelectedBlock } from "./writing";

const open = (blocks: Parameters<typeof parseBlock>[0][]) =>
  createEditor({
    definition: testDocument,
    element: document.createElement("div"),
    extensions: [],
    initialBlocks: blocks.map(parseBlock),
    onCommit: () => {},
  });
const text = (id: string, children?: unknown[]) => ({
  content: `text ${id}`,
  id,
  type: "paragraph",
  ...(children && { children }),
});
const divider = (id: string) => ({ id, type: "divider" });
type OpenEditor = ReturnType<typeof open>;
const selected = ({ state: { doc, selection } }: OpenEditor) =>
  doc.textBetween(selection.from, selection.to, "|");

test.each([
  ["moving up", (state: OpenEditor["state"]) => moveSelectedBlock(state, -1)],
  ["indenting", (state: OpenEditor["state"]) => indentBlock(state)],
])(
  "text from a nested block to one after its parent stays selected after %s",
  (_, run) => {
    const editor = open([
      text("above"),
      text("parent", [text("child")]),
      text("last"),
    ]);
    const { doc, tr } = editor.state;
    const at = (id: string, offset: number) =>
      blockAt(doc, id).pos + 2 + offset;
    editor.view.dispatch(
      tr.setSelection(TextSelection.create(doc, at("child", 2), at("last", 3))),
    );
    const before = selected(editor);
    const moved = run(editor.state);
    if (!moved) throw new Error("Nothing moved");
    editor.view.dispatch(moved);
    expect(selected(editor)).toBe(before);
    expect(selectedBlocks(editor.state).map(({ id }) => id)).toEqual([
      "parent",
      "last",
    ]);
    editor.destroy();
  },
);

test("a cursor beside a divider stays there when another block changes", () => {
  const editor = open([
    text("first"),
    divider("one"),
    divider("two"),
    text("last"),
  ]);
  const { doc, tr } = editor.state;
  editor.view.dispatch(
    tr.setSelection(new GapCursor(doc.resolve(blockAt(doc, "two").pos))),
  );
  applyAcceptedOperations(editor, [
    {
      data: { content: "a longer text", type: "paragraph" },
      id: "first",
      type: "update",
    },
  ]);
  const { selection } = editor.state;
  expect(selection).toBeInstanceOf(GapCursor);
  expect(selection.from).toBe(blockAt(editor.state.doc, "two").pos);
  // Without the divider there is no such place, so it goes to the text above.
  applyAcceptedOperations(editor, [
    { id: "one", type: "remove" },
    { id: "two", type: "remove" },
  ]);
  expect(editor.state.selection).toBeInstanceOf(TextSelection);
  editor.destroy();
});

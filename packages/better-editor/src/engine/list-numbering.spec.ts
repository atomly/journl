// @vitest-environment jsdom

import { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { expect, test } from "vitest";
import { clipboardText } from "../serialization/clipboard";
import { decodeBlocks } from "../serialization/tiptap";
import { type DocumentBlock, parseBlock } from "../testing/contract";
import {
  testDocumentExtensions,
  testDocumentNode as toTiptapDocument,
} from "../testing/extensions";
import { blockAt } from "./identity";
import { keysExtension } from "./keys";
import { listNumberingKey } from "./list-numbering";
import { changeBlockType } from "./writing";
import { writingExtension } from "./writing-extension";

const item = (id: string, start?: number): DocumentBlock =>
  parseBlock({
    content: id,
    id,
    type: "numberedListItem",
    ...(start === undefined ? {} : { props: { start } }),
  });

test("contiguous lists ignore legacy item ordinals and preserve each run’s start", () => {
  const blocks = [
    item("a", 1),
    { ...item("b", 2), children: [item("nested-0", 0), item("nested-1", 1)] },
    item("c", 2),
    item("legacy", 4),
    item("following"),
    parseBlock({ content: "Break", id: "break", type: "paragraph" }),
    item("reset", 9),
  ];
  const editor = new Editor({
    content: toTiptapDocument(blocks).toJSON(),
    element: document.createElement("div"),
    extensions: testDocumentExtensions(),
  });
  try {
    const numbers = () =>
      [
        ...editor.view.dom.querySelectorAll(
          '[data-better-editor-body="numberedListItem"]',
        ),
      ].map((el) => el.getAttribute("data-start"));
    expect(numbers()).toEqual(["1", "2", "0", "1", "3", "4", "5", "9"]);
    expect(decodeBlocks(editor.state.doc)).toEqual(
      decodeBlocks(toTiptapDocument(blocks)),
    );
    const decorations = listNumberingKey.getState(editor.state);
    editor.view.dispatch(
      editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 2)),
    );
    expect(listNumberingKey.getState(editor.state)).toBe(decorations);
    const target = blockAt(editor.state.doc, "b");
    editor.view.dispatch(
      editor.state.tr.delete(target.pos, target.pos + target.node.nodeSize),
    );
    expect(numbers()).toEqual(["1", "2", "3", "4", "9"]);
    expect(clipboardText(editor.state.doc.content)).toContain(
      "1. a\n2. c\n3. legacy\n4. following",
    );
    expect(clipboardText(editor.state.doc.content)).toContain(
      "Break\n\n9. reset",
    );
  } finally {
    editor.destroy();
  }
});

test("Enter and type conversion continue an implicit numbered run", () => {
  const editor = new Editor({
    content: toTiptapDocument([
      item("a", 1),
      item("b", 2),
      item("c", 3),
      parseBlock({ content: "Tail", id: "tail", type: "paragraph" }),
    ]).toJSON(),
    editorProps: { handleScrollToSelection: () => true },
    element: document.createElement("div"),
    extensions: [
      ...testDocumentExtensions(),
      keysExtension(() => "new-item"),
      writingExtension(() => "new-item"),
    ],
  });
  try {
    const second = blockAt(editor.state.doc, "b");
    editor.view.dispatch(
      editor.state.tr.setSelection(
        TextSelection.create(
          editor.state.doc,
          second.pos + 2 + (second.node.firstChild?.content.size ?? 0),
        ),
      ),
    );
    editor.commands.keyboardShortcut("Enter");
    expect(decodeBlocks(editor.state.doc).map((block) => block.id)).toEqual([
      "a",
      "b",
      "new-item",
      "c",
      "tail",
    ]);
    const tail = blockAt(editor.state.doc, "tail");
    editor.view.dispatch(
      editor.state.tr.setSelection(
        TextSelection.create(editor.state.doc, tail.pos + 2),
      ),
    );
    const conversion = changeBlockType(editor.state, "numberedListItem");
    if (!conversion) throw new Error("Expected list conversion");
    editor.view.dispatch(conversion);
    expect(
      [
        ...editor.view.dom.querySelectorAll(
          '[data-better-editor-body="numberedListItem"]',
        ),
      ].map((el) => el.getAttribute("data-start")),
    ).toEqual(["1", "2", "3", "4", "5"]);
  } finally {
    editor.destroy();
  }
});

// @vitest-environment jsdom

import type { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { afterEach, expect, test } from "vitest";
import { parseBlock, testDocument } from "../testing/contract";
import { selectBlocks } from "./block-selection";
import { createEditor } from "./editor";
import { markBlocks } from "./selection-mark";

const atom = { label: "The lake", source: "lake" };
const url = "https://example.com/lake";
const below = { content: "Below", id: "below", type: "paragraph" };

/** One block of each kind. */
const kinds: { content?: unknown; props?: object; type: string }[] = [
  { content: "Text", type: "paragraph" },
  { content: "Text", props: { level: 2 }, type: "heading" },
  { content: "Text", type: "quote" },
  { content: "Text", type: "callout" },
  { content: "Text", type: "bulletListItem" },
  { content: "Text", type: "toggleListItem" },
  { content: "Text", type: "numberedListItem" },
  { content: "Text", type: "checkListItem" },
  { content: "Text", type: "codeBlock" },
  {
    content: {
      rows: [{ cells: [{ content: "Text", type: "tableCell" }] }],
      type: "tableContent",
    },
    type: "table",
  },
  { type: "divider" },
  { type: "tableOfContents" },
  { props: { url }, type: "image" },
  { props: { url }, type: "video" },
  { props: { url }, type: "audio" },
  { props: { url }, type: "file" },
  { props: atom, type: "bookmark" },
];

const callout = {
  children: [
    {
      content: [{ props: atom, type: "citation" }],
      id: "line",
      type: "paragraph",
    },
    { id: "card", props: atom, type: "bookmark" },
  ],
  content: "Text",
  id: "callout",
  type: "callout",
};

const editors: Editor[] = [];
afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

function open(...blocks: object[]) {
  const editor = createEditor({
    definition: testDocument,
    element: document.createElement("div"),
    initialBlocks: blocks.map(parseBlock),
  });
  editors.push(editor);
  editor.view.setProps({ handleScrollToSelection: () => true });
  return {
    editor,
    /** What is marked as selected. */
    marks: () =>
      [...editor.view.dom.querySelectorAll<HTMLElement>("[data-selected]")].map(
        ({ dataset }) => dataset.blockId ?? "mention",
      ),
    select: (first: string, last = first) =>
      editor.view.dispatch(selectBlocks(editor.state, first, last)),
  };
}

test.each(kinds)("a selected $type is marked", (block) => {
  const { editor, marks, select } = open({ ...block, id: "a" }, below);
  select("a");
  expect(marks()).toEqual(["a"]);
  editor.commands.setTextSelection(editor.state.doc.content.size - 2);
  expect(marks()).toEqual([]);
});

test("one mark covers a block with everything inside it", () => {
  const { marks, select } = open(callout);
  select("callout");
  expect(marks()).toEqual(["callout"]);
  select("card");
  expect(marks()).toEqual(["card"]);
});

test("a card and a mention in selected text are marked", () => {
  const { editor, marks } = open(callout, below);
  const { doc, tr } = editor.state;
  const end = doc.content.size - 2;
  editor.view.dispatch(tr.setSelection(TextSelection.create(doc, 2, end)));
  expect(marks()).toEqual(["mention", "card"]);
});

test("the bar marks the blocks that it is for, also around a cursor", () => {
  const { editor, marks } = open(callout, below);
  editor.commands.setTextSelection(editor.state.doc.content.size - 2);
  markBlocks(editor, "blocks");
  expect(marks()).toEqual(["below"]);
  markBlocks(editor, "nothing");
  expect(marks()).toEqual([]);
  markBlocks(editor);
  expect(marks()).toEqual([]);
});

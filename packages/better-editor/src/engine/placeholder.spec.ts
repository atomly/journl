// @vitest-environment jsdom

import type { Editor } from "@tiptap/core";
import { afterEach, expect, test } from "vitest";
import { type DocumentBlock, testDocument } from "../testing/contract";
import { blockPresentationExtensions } from "../ui/block-presentation";
import { createEditor } from "./editor";
import { blockAt } from "./identity";
import { blockPlaceholder, placeholderExtension } from "./placeholder";

const editors: Editor[] = [];
afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

function setup(initialBlocks: DocumentBlock[], emptyDocument?: string) {
  const editor = createEditor({
    definition: testDocument,
    element: document.createElement("div"),
    extensions: [
      ...blockPresentationExtensions(),
      placeholderExtension.configure({
        emptyDocument: () => emptyDocument,
        text: (body) =>
          body.type.name === "paragraph" ? "Write" : blockPlaceholder(body),
      }),
    ],
    initialBlocks,
  });
  editors.push(editor);
  return {
    editor,
    enter: (id: string) =>
      editor.commands.setTextSelection(blockAt(editor.state.doc, id).pos + 2),
    hover: (id: string) =>
      editor.view.dom
        .querySelector(`[data-block-id="${id}"] [data-better-editor-body]`)
        ?.dispatchEvent(
          new PointerEvent("pointermove", {
            bubbles: true,
            pointerType: "mouse",
          }),
        ),
    shown: () =>
      [
        ...editor.view.dom.querySelectorAll<HTMLElement>("[data-placeholder]"),
      ].map(({ dataset }) => [dataset.placeholder, dataset.placeholderWhen]),
  };
}

const blocks: DocumentBlock[] = [
  { content: "Some text", id: "text", type: "paragraph" },
  { content: "", id: "empty", type: "paragraph" },
  {
    content: "",
    id: "toggle",
    props: { isToggleable: true, level: 2 },
    type: "heading",
  },
];

test("an empty block shows its hint with the cursor in it or the mouse over it", () => {
  const f = setup(blocks);
  f.enter("text");
  expect(f.shown()).toEqual([]);
  f.enter("empty");
  expect(f.shown()).toEqual([["Write", "focus"]]);
  f.hover("toggle");
  expect(f.shown()).toEqual([
    ["Write", "focus"],
    ["Toggle heading 2", "always"],
  ]);
  f.hover("text");
  expect(f.shown()).toEqual([["Write", "focus"]]);
  f.editor.commands.insertContent("a");
  expect(f.shown()).toEqual([]);
});

test("a note with one empty paragraph always shows the hint", () => {
  const f = setup([{ content: "", id: "only", type: "paragraph" }]);
  expect(f.shown()).toEqual([["Write", "always"]]);
  expect(f.editor.view.dom.getAttribute("aria-placeholder")).toBe("Write");
  f.editor.setEditable(false);
  expect(f.shown()).toEqual([]);
});

test("an empty document can have a hint of its own", () => {
  const empty = setup(
    [{ content: "", id: "only", type: "paragraph" }],
    "Start writing",
  );
  expect(empty.shown()).toEqual([["Start writing", "always"]]);
  const written = setup(blocks, "Start writing");
  written.enter("empty");
  expect(written.shown()).toEqual([["Write", "focus"]]);
});

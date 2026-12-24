// @vitest-environment jsdom

import type { Editor } from "@tiptap/core";
import { afterEach, expect, test } from "vitest";
import { selectedBlock } from "../engine/commands";
import { createEditor } from "../engine/editor";
import { blockAt } from "../engine/identity";
import { interchange } from "../serialization/interchange";
import { markdownClipboard } from "../serialization/markdown-paste";
import { fromTiptapDocument } from "../serialization/tiptap";
import { type DocumentBlock, testDocument } from "../testing/contract";

const editors: Editor[] = [];
afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

function setup(initialBlocks: DocumentBlock[]) {
  const editor = createEditor({
    definition: testDocument,
    element: document.createElement("div"),
    extensions: [],
    initialBlocks,
  });
  editors.push(editor);
  editor.view.setProps({ handleScrollToSelection: () => true });
  return {
    blocks: () => fromTiptapDocument(testDocument, editor.state.doc),
    editor,
    press: (key: string, id: string, offset: number) => {
      const { pos } = blockAt(editor.state.doc, id);
      editor.commands.setTextSelection(pos + 2 + offset);
      editor.view.dom.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key }),
      );
    },
    types: () =>
      fromTiptapDocument(testDocument, editor.state.doc).map(
        ({ type }) => type,
      ),
  };
}

const callout: DocumentBlock = {
  content: "Mind the step",
  id: "callout",
  type: "callout",
};

test("Enter leaves a callout, and Backspace at its start removes the box", () => {
  const f = setup([callout]);
  f.press("Enter", "callout", "Mind the step".length);
  expect(f.types()).toEqual(["callout", "paragraph"]);
  f.press("Backspace", "callout", 0);
  expect(f.types()).toEqual(["paragraph", "paragraph"]);
});

test("Backspace at the start keeps the text apart from the text above", () => {
  const f = setup([
    { content: "Above", id: "above", type: "paragraph" },
    callout,
  ]);
  f.press("Backspace", "callout", 0);
  expect(f.blocks()).toMatchObject([
    { content: [{ text: "Above" }], type: "paragraph" },
    { content: [{ text: "Mind the step" }], type: "paragraph" },
  ]);
});

test("Enter at the end keeps the blocks inside the callout", () => {
  const f = setup([
    {
      ...callout,
      children: [{ content: "Inside", id: "inside", type: "paragraph" }],
    },
  ]);
  f.press("Enter", "callout", "Mind the step".length);
  expect(f.blocks()).toMatchObject([
    { children: [{ id: "inside" }], id: "callout", type: "callout" },
    { type: "paragraph" },
  ]);
  expect(selectedBlock(f.editor.state)?.index).toBe(1);
});

test("a callout survives as Markdown", () => {
  const { html, markdown } = interchange(testDocument);
  expect(html([callout])).toBe("<aside>Mind the step</aside>");
  expect(markdown([callout])).toBe("> [!NOTE]\n> Mind the step");

  const read = (text: string) => {
    const { state } = setup([callout]).editor;
    let id = 0;
    const { content } = markdownClipboard(
      text,
      state.doc.resolve(2),
      () => `new-${++id}`,
    );
    return content.content.map((block) => [
      block.firstChild?.type.name,
      block.firstChild?.textContent,
      block.childCount > 1 ? block.child(1).textContent : "",
    ]);
  };
  expect(read(markdown([callout]))).toEqual([["callout", "Mind the step", ""]]);
  expect(read("> [!TIP]\n>\n> First\n>\n> Second")).toEqual([
    ["callout", "First", "Second"],
  ]);
  expect(read("> A plain\n> quote")).toEqual([["quote", "A plain\nquote", ""]]);
});

test("the blocks inside a callout stay inside it as Markdown", () => {
  const nested: DocumentBlock = {
    ...callout,
    children: [
      { content: "Second line", id: "second", type: "paragraph" },
      {
        children: [{ content: "Deeper", id: "deeper", type: "bulletListItem" }],
        content: "In a list",
        id: "list",
        type: "bulletListItem",
      },
    ],
  };
  const text = interchange(testDocument).markdown([nested]);
  const { editor } = setup([callout]);
  let id = 0;
  const { content } = markdownClipboard(
    text,
    editor.state.doc.resolve(2),
    () => `new-${++id}`,
  );
  const pasted = editor.state.doc.type.create(null, content);
  expect(fromTiptapDocument(testDocument, pasted)).toMatchObject([
    {
      children: [
        { content: [{ text: "Second line" }], type: "paragraph" },
        {
          children: [{ content: [{ text: "Deeper" }], type: "bulletListItem" }],
          content: [{ text: "In a list" }],
          type: "bulletListItem",
        },
      ],
      content: [{ text: "Mind the step" }],
      type: "callout",
    },
  ]);
});

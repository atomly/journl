// @vitest-environment jsdom

import { createEditor } from "@acme/better-editor/engine/editor";
import {
  changeBlockType,
  removeSelectedBlock,
} from "@acme/better-editor/engine/writing";
import { defineBlock } from "@acme/better-editor/spec/block";
import { compose } from "@acme/better-editor/spec/compose";
import { expect, test, vi } from "vitest";
import { z } from "zod/v4";
import { handbook } from "../testing/handbook";

test("a plain DOM editor edits an independent callout without losing its inline atom", () => {
  const commit = vi.fn();
  const editor = createEditor({
    definition: handbook,
    element: document.createElement("div"),
    extensions: [],
    initialBlocks: [
      {
        content: [{ props: { label: "Ada", userId: "1" }, type: "mention" }],
        id: "a",
        props: { tone: "note" },
        type: "callout",
      },
    ],
    onCommit: commit,
  });
  try {
    expect(editor.view.dom.textContent).toContain("@Ada");
    expect(changeBlockType(editor.state, "codeBlock")).toBeNull();
    editor.view.dispatch(editor.state.tr.insertText("hello", 2));
    expect(commit).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          content: [
            expect.objectContaining({ text: "hello" }),
            expect.objectContaining({ type: "mention" }),
          ],
          id: "a",
        }),
      ],
      [expect.objectContaining({ id: "a", type: "update" })],
    );
  } finally {
    editor.destroy();
  }
});
test("a custom default accepts typing after deleting the last block", () => {
  const definition = compose(
    defineBlock("line", {
      content: "inline",
      default: true,
      props: z.strictObject({ tone: z.string().default("note") }),
    }),
  );
  const editor = createEditor({
    definition,
    element: document.createElement("div"),
    extensions: [],
    initialBlocks: [
      {
        content: "Discard me",
        id: "old",
        props: { tone: "warning" },
        type: "line",
      },
    ],
  });
  try {
    const tr = removeSelectedBlock(editor.state, () => "new");
    if (!tr) throw new Error("Expected selection");
    editor.view.dispatch(tr);
    expect(editor.state.doc.firstChild?.attrs.id).toBe("new");
    editor.view.dispatch(editor.state.tr.insertText("Replacement"));
    expect(editor.view.dom.textContent).toBe("Replacement");
    expect(editor.state.doc.firstChild?.firstChild?.attrs.props).toEqual({
      tone: "note",
    });
  } finally {
    editor.destroy();
  }
});

test("an edit made while committing is committed after the one before it", () => {
  const texts: unknown[] = [];
  const editor = createEditor({
    definition: handbook,
    element: document.createElement("div"),
    initialBlocks: [{ content: "", id: "a", type: "paragraph" }],
    onCommit: (blocks, operations) => {
      texts.push([editor.state.doc.textContent, blocks.length, operations]);
      if (texts.length === 1) editor.commands.insertContent(" world");
    },
  });
  try {
    editor.commands.insertContent("Hello");
    expect(texts).toMatchObject([
      ["Hello", 1, [{ data: { content: [{ text: "Hello" }] }, id: "a" }]],
      [
        "Hello world",
        1,
        [{ data: { content: [{ text: "Hello world" }] }, id: "a" }],
      ],
    ]);
  } finally {
    editor.destroy();
  }
});

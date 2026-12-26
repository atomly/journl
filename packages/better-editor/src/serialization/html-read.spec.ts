// @vitest-environment jsdom

import { createEditor } from "@acme/better-editor/engine/editor";
import { quote } from "@acme/better-editor/nodes/quote";
import { defineBlock } from "@acme/better-editor/spec/block";
import { compose } from "@acme/better-editor/spec/compose";
import { expect, test } from "vitest";
import { z } from "zod/v4";
import { comments } from "../testing/handbook";
import { decodeBlocks } from "./tiptap";

/** Blocks that the editor knows nothing about. */
const tip = defineBlock("tip", {
  content: "inline",
  html: {
    read: {
      matches: "aside, div.note",
      props: ({ className }) => ({ tone: className || "plain" }),
    },
  },
  props: z.strictObject({ tone: z.string() }),
});
const task = defineBlock("task", {
  content: "inline",
  html: { read: { matches: "li:has(> input)" } },
  optionalProps: true,
  props: z.strictObject({}),
});
const embed = defineBlock("embed", {
  content: "none",
  fallback: ({ url }) => ({ text: url }),
  html: {
    read: {
      matches: "iframe[src]",
      props: (element) => ({ url: element.getAttribute("src") ?? "" }),
    },
  },
  props: z.strictObject({ url: z.string() }),
});
const custom = compose(...comments, quote, tip, task, embed);

/** The blocks that pasted HTML makes, without their ids. */
function pasted(
  html: string,
  definition: typeof comments | typeof custom = custom,
) {
  const editor = createEditor({
    definition,
    element: document.createElement("div"),
    extensions: [],
    initialBlocks: [{ id: "p", type: "paragraph" }],
  });
  try {
    editor.commands.setTextSelection(2);
    editor.view.pasteHTML(
      html,
      Object.assign(new Event("paste"), { clipboardData: null }),
    );
    return decodeBlocks(editor.state.doc);
  } finally {
    editor.destroy();
  }
}
const text = (text: string) => [expect.objectContaining({ text })];

test("a new block says which HTML is one of it, and with which properties", () => {
  expect(
    pasted(
      '<p>Before</p><aside>Mind the gap</aside><div class="note">Too</div>',
    ),
  ).toMatchObject([
    { content: text("Before"), type: "paragraph" },
    { content: text("Mind the gap"), props: { tone: "plain" }, type: "tip" },
    { content: text("Too"), props: { tone: "note" }, type: "tip" },
  ]);
  expect(pasted("<aside>Alone</aside>")).toMatchObject([
    { content: text("Alone"), type: "tip" },
  ]);
});

test("each paragraph in an element is a block, and other blocks stay", () => {
  expect(
    pasted("<aside><p>One</p><blockquote>Two</blockquote><p>Three</p></aside>"),
  ).toMatchObject([
    { content: text("One"), type: "tip" },
    { content: text("Two"), type: "quote" },
    { content: text("Three"), type: "tip" },
  ]);
});

test("a new kind of list item, and a new block without text", () => {
  expect(
    pasted('<ul><li><input type="checkbox">Do it</li></ul>'),
  ).toMatchObject([{ content: text("Do it"), type: "task" }]);
  const embedded = pasted(
    '<p>Above</p><div><iframe src="https://example.com/"></iframe></div>',
  );
  expect(JSON.stringify(embedded)).toContain('"url":"https://example.com/"');
});

test("HTML that no block reads becomes text", () => {
  expect(
    pasted(
      "<h1>Title</h1><blockquote>Said</blockquote><ul><li>One<ul><li>Two</li></ul></li></ul>",
      comments,
    ),
  ).toMatchObject([
    { content: text("Title"), type: "paragraph" },
    { content: text("Said"), type: "paragraph" },
    {
      children: [{ content: text("Two") }],
      content: text("One"),
      type: "paragraph",
    },
  ]);
});

// @vitest-environment jsdom

import { Editor } from "@tiptap/core";
import javascript from "highlight.js/lib/languages/javascript";
import { expect, test } from "vitest";
import { createSyntaxHighlighting } from "../engine/code-block";
import { parseBlock } from "../testing/contract";
import {
  testDocumentExtensions,
  testDocumentNode as toTiptapDocument,
} from "../testing/extensions";
import { clipboardText } from "./clipboard";

const { extension: syntaxHighlightExtension } = createSyntaxHighlighting({
  javascript,
});

test("plain clipboard keeps list markers, nesting and partial text without unselected content", () => {
  const doc = toTiptapDocument([
    parseBlock({
      children: [{ content: "Nested", id: "b", type: "numberedListItem" }],
      content: "First",
      id: "a",
      type: "bulletListItem",
    }),
    parseBlock({ content: "Outside", id: "c", type: "paragraph" }),
  ]);
  const first = doc.firstChild;
  if (!first) throw new Error("Missing fixture");
  expect(clipboardText(doc.slice(0, first.nodeSize).content)).toContain(
    "- First\n    1. Nested",
  );
  expect(clipboardText(doc.slice(2, 5).content)).toBe("Fir");
});

test("copied lists have no blank lines between adjacent items", () => {
  const doc = toTiptapDocument([
    parseBlock({ content: "Bugs", id: "heading", type: "heading" }),
    parseBlock({ content: "First", id: "first", type: "bulletListItem" }),
    parseBlock({
      children: [
        { content: "One", id: "one", type: "numberedListItem" },
        { content: "Two", id: "two", type: "numberedListItem" },
      ],
      content: "Second",
      id: "second",
      type: "bulletListItem",
    }),
    parseBlock({ content: "Next paragraph", id: "after", type: "paragraph" }),
  ]);
  expect(clipboardText(doc.content)).toBe(
    "# Bugs\n\n- First\n- Second\n    1. One\n    2. Two\n\nNext paragraph",
  );
});

test("highlighting decorates code and leaves unsupported languages and storage content intact", () => {
  for (const language of ["javascript", "unknown-language"]) {
    const editor = new Editor({
      content: toTiptapDocument([
        parseBlock({
          content: "const value = 42;",
          id: "code",
          props: { language },
          type: "codeBlock",
        }),
      ]).toJSON(),
      element: document.createElement("div"),
      extensions: [...testDocumentExtensions(), syntaxHighlightExtension],
    });
    expect(editor.view.dom.querySelector("pre")?.textContent).toBe(
      "const value = 42;",
    );
    if (language === "javascript")
      expect(editor.view.dom.querySelector(".hljs-keyword")).not.toBeNull();
    editor.destroy();
  }
});

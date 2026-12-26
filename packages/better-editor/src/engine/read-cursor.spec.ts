// @vitest-environment jsdom

import { createEditor } from "@acme/better-editor/engine/editor";
import { afterEach, beforeEach, expect, test } from "vitest";
import { testDocument } from "../testing/contract";

let editor: ReturnType<typeof createEditor>;

beforeEach(() => {
  const element = document.createElement("div");
  document.body.append(element);
  editor = createEditor({
    definition: testDocument,
    element,
    extensions: [],
    initialBlocks: [
      { content: "Outer", id: "outer", type: "paragraph" },
      { content: "Inner", id: "inner", type: "paragraph" },
    ],
    onCommit: () => {},
  });
  editor.on("destroy", () => element.remove());
  // Scrolling needs a layout, which jsdom doesn't have.
  editor.setOptions({
    editorProps: {
      ...editor.options.editorProps,
      handleScrollToSelection: () => true,
    },
  });
  editor.commands.setTextSelection(editor.state.doc.content.size - 2);
  editor.view.focus();
  expect(cursor()).toEqual(["Inner", 5]);
});
afterEach(() => editor.destroy());

/** Where the editor has its cursor. */
function cursor() {
  const { $head } = editor.state.selection;
  return [$head.parent.textContent, $head.parentOffset];
}

/** Move the cursor as the browser does, before it sends `selectionchange`. */
function moveInBrowser(text: string, offset: number) {
  const body = [
    ...editor.view.dom.querySelectorAll("[data-better-editor-body]"),
  ].find((element) => element.textContent === text);
  const node = document
    .createTreeWalker(body ?? document, NodeFilter.SHOW_TEXT)
    .nextNode();
  if (!node) throw new Error(`No text ${text}`);
  getSelection()?.collapse(node, offset);
}

function press(key: string, options: KeyboardEventInit = {}) {
  editor.view.dom.dispatchEvent(
    new KeyboardEvent("keydown", {
      bubbles: true,
      cancelable: true,
      key,
      ...options,
    }),
  );
}

test("a key works from where the browser has the cursor", () => {
  moveInBrowser("Outer", 5);
  expect(cursor()).toEqual(["Inner", 5]);
  press("Enter");
  expect(cursor()).toEqual(["", 0]);
  expect(
    [...editor.view.dom.querySelectorAll("[data-better-editor-body]")].map(
      (body) => body.textContent,
    ),
  ).toEqual(["Outer", "", "Inner"]);
});

test("a key changes nothing when the editor already has the cursor", () => {
  let transactions = 0;
  editor.on("transaction", () => transactions++);
  press("Shift");
  expect(transactions).toBe(0);
  moveInBrowser("Outer", 2);
  press("Shift");
  press("Shift");
  expect(transactions).toBe(1);
  expect(cursor()).toEqual(["Outer", 2]);
});

test.each([
  ["an input method", { isComposing: true }],
  ["the keyboard of a phone", { keyCode: 229 }],
])("%s keeps its text while it composes", (_name, options) => {
  moveInBrowser("Outer", 2);
  press("Enter", options);
  expect(cursor()).toEqual(["Inner", 5]);
  expect(editor.state.doc.textContent).toBe("OuterInner");
});

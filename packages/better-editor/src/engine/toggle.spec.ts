// @vitest-environment jsdom

import type { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { afterEach, expect, test } from "vitest";
import { fromTiptapDocument } from "../serialization/tiptap";
import { type DocumentBlock, testDocument } from "../testing/contract";
import { blockPresentationExtensions } from "../ui/block-presentation";
import { createDocumentEditor } from "./editor";
import { blockAt } from "./identity";
import { changeBlockType } from "./writing";

const editors: Editor[] = [];
afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

const paragraph = (id: string, content = id) =>
  ({ content, id, type: "paragraph" }) as const;
const heading = (
  id: string,
  level: 1 | 2 | 3 | 4 | 5 | 6,
  isToggleable = false,
  children?: DocumentBlock[],
) =>
  ({
    content: id,
    id,
    props: { isToggleable, level },
    type: "heading",
    ...(children ? { children } : {}),
  }) as const;

function setup(initialBlocks: DocumentBlock[]) {
  const element = document.createElement("div");
  document.body.append(element);
  const editor = createDocumentEditor({
    definition: testDocument,
    element,
    extensions: blockPresentationExtensions(),
    initialBlocks,
  });
  editors.push(editor);
  editor.on("destroy", () => element.remove());
  editor.view.setProps({ handleScrollToSelection: () => true });
  editor.view.focus();
  /** Each block as its text, or as `[text, children]`. */
  const outline = () => {
    const read = (block: DocumentBlock): unknown => {
      const text = blockAt(editor.state.doc, block.id).node.firstChild
        ?.textContent;
      return block.children?.length ? [text, block.children.map(read)] : text;
    };
    return fromTiptapDocument(testDocument, editor.state.doc).map(read);
  };
  const caret = (id: string, at: "start" | "end" = "end") => {
    const { node, pos } = blockAt(editor.state.doc, id);
    const size = node.firstChild?.content.size ?? 0;
    editor.view.dispatch(
      editor.state.tr.setSelection(
        TextSelection.create(
          editor.state.doc,
          pos + 2 + (at === "end" ? size : 0),
        ),
      ),
    );
  };
  const select = (from: string, to: string) => {
    const start = blockAt(editor.state.doc, from).pos + 2;
    const last = blockAt(editor.state.doc, to);
    editor.view.dispatch(
      editor.state.tr.setSelection(
        TextSelection.create(
          editor.state.doc,
          start,
          last.pos + 2 + (last.node.firstChild?.content.size ?? 0),
        ),
      ),
    );
  };
  const press = (key: string, options: KeyboardEventInit = {}) =>
    editor.view.dom.dispatchEvent(
      new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key,
        ...options,
      }),
    );
  const type = (text: string) => {
    for (const char of text) {
      const { from, to } = editor.state.selection;
      const insert = () => editor.state.tr.insertText(char);
      const handled = editor.view.someProp("handleTextInput", (handler) =>
        handler(editor.view, from, to, char, insert),
      );
      if (!handled) editor.view.dispatch(insert());
    }
  };
  const block = (id: string) => {
    const dom = editor.view.nodeDOM(blockAt(editor.state.doc, id).pos);
    if (!(dom instanceof HTMLElement)) throw new Error(`No element for ${id}`);
    return dom;
  };
  const collapsed = (id: string) => block(id).dataset.collapsed === "true";
  const clickArrow = (id: string) =>
    block(id)
      .querySelector<HTMLButtonElement>(
        "[data-better-editor-block-controls] button",
      )
      ?.click();
  const cursorText = () => editor.state.selection.$head.parent.textContent;
  return {
    caret,
    clickArrow,
    collapsed,
    cursorText,
    editor,
    outline,
    press,
    select,
    type,
  };
}

test("Enter at the end of a toggle heading writes inside it", () => {
  const f = setup([heading("Section", 2, true), paragraph("after")]);
  f.caret("Section");
  f.press("Enter");
  f.type("one");
  f.press("Enter");
  f.type("two");
  expect(f.outline()).toEqual([["Section", ["one", "two"]], "after"]);
});

test("Enter puts new writing above what the section already holds", () => {
  const f = setup([heading("Section", 2, true, [paragraph("old")])]);
  f.caret("Section");
  f.press("Enter");
  f.type("new");
  expect(f.outline()).toEqual([["Section", ["new", "old"]]]);
});

test("Enter on a collapsed heading writes below it and keeps its content", () => {
  const f = setup([heading("Section", 2, true, [paragraph("old")])]);
  f.caret("Section");
  f.clickArrow("Section");
  f.press("Enter");
  f.type("new");
  expect(f.outline()).toEqual([["Section", ["old"]], "new"]);
  expect(f.collapsed("Section")).toBe(true);
});

test("Enter on an empty last line leaves the section", () => {
  const f = setup([heading("Section", 2, true)]);
  f.caret("Section");
  f.press("Enter");
  f.type("inside");
  f.press("Enter");
  f.press("Enter");
  f.type("outside");
  expect(f.outline()).toEqual([["Section", ["inside"]], "outside"]);
});

test("a heading that becomes a toggle takes in its section", () => {
  const f = setup([
    heading("Two", 2),
    paragraph("a"),
    heading("Three", 3),
    paragraph("b"),
    heading("Next two", 2),
    paragraph("c"),
  ]);
  f.caret("Two");
  const before = f.outline();
  const tr = changeBlockType(f.editor.state, "heading", {
    isToggleable: true,
    level: 2,
  });
  if (!tr) throw new Error("The heading did not change");
  f.editor.view.dispatch(tr);
  expect(f.outline()).toEqual([["Two", ["a", "Three", "b"]], "Next two", "c"]);
  expect(f.cursorText()).toBe("Two");
  f.editor.commands.undo();
  expect(f.outline()).toEqual(before);
});

test("a toggle list item that becomes a heading takes in its section", () => {
  const f = setup([
    { content: "Item", id: "item", type: "toggleListItem" },
    paragraph("a"),
  ]);
  f.caret("item");
  const tr = changeBlockType(f.editor.state, "heading", {
    isToggleable: true,
    level: 1,
  });
  if (!tr) throw new Error("The item did not change");
  f.editor.view.dispatch(tr);
  expect(f.outline()).toEqual([["Item", ["a"]]]);
});

test("turning a toggle back into a heading keeps its content", () => {
  const f = setup([heading("Section", 2, true, [paragraph("a")])]);
  f.caret("Section");
  f.clickArrow("Section");
  const tr = changeBlockType(f.editor.state, "heading", {
    isToggleable: false,
    level: 2,
  });
  if (!tr) throw new Error("The heading did not change");
  f.editor.view.dispatch(tr);
  expect(f.outline()).toEqual([["Section", ["a"]]]);
  expect(f.collapsed("Section")).toBe(false);
});

test.each([
  ["#> ", 1],
  ["##> ", 2],
  ["###> ", 3],
  ["######> ", 6],
])("typing %j makes a toggle heading of level %i", (shortcut, level) => {
  const f = setup([paragraph("a", ""), paragraph("b")]);
  f.caret("a");
  f.type(`${shortcut}Title`);
  expect(f.outline()).toEqual([["Title", ["b"]]]);
  expect(
    blockAt(f.editor.state.doc, "a").node.firstChild?.attrs.props,
  ).toMatchObject({ isToggleable: true, level });
});

test('typing "> " before a heading makes it a toggle of the same level', () => {
  const f = setup([heading("Title", 3), paragraph("a")]);
  f.caret("Title", "start");
  f.type("> ");
  expect(f.outline()).toEqual([["Title", ["a"]]]);
  expect(
    blockAt(f.editor.state.doc, "Title").node.firstChild?.attrs.props,
  ).toMatchObject({ isToggleable: true, level: 3 });
});

test("the arrow of a selected toggle sets every selected toggle alike", () => {
  const f = setup([
    heading("one", 2, true, [paragraph("a")]),
    heading("two", 2, true, [paragraph("b")]),
    paragraph("plain"),
    heading("three", 2, true, [paragraph("c")]),
    heading("outside", 2, true, [paragraph("d")]),
  ]);
  f.clickArrow("two");
  const states = () =>
    ["one", "two", "three", "outside"].map((id) => f.collapsed(id));
  expect(states()).toEqual([false, true, false, false]);
  f.select("one", "three");
  f.clickArrow("one");
  expect(states()).toEqual([true, true, true, false]);
  f.clickArrow("three");
  expect(states()).toEqual([false, false, false, false]);
  f.clickArrow("outside");
  expect(states()).toEqual([false, false, false, true]);
});

test("collapsing moves the cursor out of the hidden content", () => {
  const f = setup([heading("Section", 2, true, [paragraph("a")])]);
  f.caret("a");
  f.clickArrow("Section");
  expect(f.collapsed("Section")).toBe(true);
  expect(f.cursorText()).toBe("Section");
});

test("moving a block into a collapsed toggle opens it", () => {
  const f = setup([
    heading("Section", 2, true, [paragraph("a")]),
    paragraph("b"),
  ]);
  f.clickArrow("Section");
  f.caret("b");
  f.press("Tab");
  expect(f.outline()).toEqual([["Section", ["a", "b"]]]);
  expect(f.collapsed("Section")).toBe(false);
});

test("Mod+Enter collapses and expands without changing the document", () => {
  const f = setup([heading("Section", 2, true, [paragraph("a")])]);
  f.caret("Section");
  const { doc } = f.editor.state;
  f.press("Enter", { ctrlKey: true });
  expect(f.collapsed("Section")).toBe(true);
  f.press("Enter", { ctrlKey: true });
  expect(f.collapsed("Section")).toBe(false);
  expect(f.editor.state.doc).toBe(doc);
});

test("Backspace on a new empty line inside goes back to the heading", () => {
  const f = setup([heading("Section", 2, true)]);
  f.caret("Section");
  f.press("Enter");
  f.press("Backspace");
  expect(f.outline()).toEqual(["Section"]);
  expect(f.cursorText()).toBe("Section");
});

// @vitest-environment jsdom

import { TextSelection } from "@tiptap/pm/state";
import { describe, expect, test } from "vitest";
import { createEditor } from "../engine/editor";
import {
  type DocumentBlock,
  parseBlock,
  testDocument,
} from "../testing/contract";
import { interchange } from "./interchange";
import { decodeBlocks } from "./tiptap";

const { markdown } = interchange(testDocument);

const item = (text: string, children: DocumentBlock[] = []) =>
  parseBlock({ children, content: text, id: text, type: "bulletListItem" });
const line = (text: string) =>
  parseBlock({ content: text, id: text || "empty", type: "paragraph" });

function open(blocks: DocumentBlock[]) {
  const element = document.body.appendChild(document.createElement("div"));
  const editor = createEditor({
    definition: testDocument,
    element,
    extensions: [],
    initialBlocks: blocks,
  });
  editor.on("destroy", () => element.remove());
  const shown = () =>
    markdown(decodeBlocks(editor.state.doc), { compactLists: true });
  return { editor, shown };
}

type Opened = ReturnType<typeof open>["editor"];

/** Select from the start of one text to the end of another. */
function select({ state, view }: Opened, from: string, to: string) {
  const at = (text: string) => {
    let found = -1;
    state.doc.descendants((node, position) => {
      if (node.text === text) found = position;
    });
    if (found < 0) throw new Error(`Missing text: ${text}`);
    return found;
  };
  view.dispatch(
    state.tr.setSelection(
      TextSelection.create(state.doc, at(from), at(to) + to.length),
    ),
  );
}

/** What the browser does for a shortcut. jsdom has no clipboard. */
function clipboard(
  { view }: Opened,
  type: "copy" | "cut" | "paste",
  given: Record<string, string> = {},
) {
  const data = new Map(Object.entries(given));
  const event = new Event(type, { bubbles: true, cancelable: true });
  view.dom.dispatchEvent(
    Object.assign(event, {
      clipboardData: {
        clearData: () => data.clear(),
        files: [],
        getData: (key: string) => data.get(key) ?? "",
        setData: (key: string, value: string) => data.set(key, value),
      },
    }),
  );
  expect(event.defaultPrevented).toBe(true);
  return Object.fromEntries(data);
}

test.each([
  {
    blocks: [item("One", [item("Two"), item("Three")]), line("Four")],
    copied: "- Two\n- Three\n\nFour",
    from: "Two",
    left: "- One\n    - ",
    name: "a nested block to a block after its parent",
    to: "Four",
  },
  {
    blocks: [
      item("One", [item("Two", [item("Three")]), item("Four")]),
      item("Five", [item("Six")]),
    ],
    copied: "- Three\n- Four\n- Five\n    - Six",
    from: "Three",
    left: "- One\n    - Two\n        - ",
    name: "two levels down to another nested block",
    to: "Six",
  },
  {
    blocks: [item("One", [item("Two", [item("Three"), item("Four")])])],
    copied: "- Three\n- Four",
    from: "Three",
    left: "- One\n    - Two",
    name: "two blocks in the same nested block",
    to: "Four",
  },
  {
    blocks: [item("One"), item("Two"), item("Three"), line("Four")],
    copied: "- Two\n- Three\n\nFour",
    from: "Two",
    left: "- One\n- ",
    name: "blocks on one level",
    to: "Four",
  },
])("copy, cut and paste $name", ({ blocks, copied, from, left, to }) => {
  const { editor, shown } = open(blocks);
  const before = shown();
  select(editor, from, to);
  const data = clipboard(editor, "copy");
  expect(data["text/plain"]).toBe(copied);
  expect(shown()).toBe(before);

  expect(clipboard(editor, "cut")).toEqual(data);
  expect(shown()).toBe(left);
  editor.commands.undo();
  expect(shown()).toBe(before);
  editor.destroy();

  for (const type of ["text/html", "text/plain"]) {
    const other = open([line("")]);
    other.editor.commands.setTextSelection(2);
    clipboard(other.editor, "paste", { [type]: data[type] ?? "" });
    expect(other.shown()).toBe(copied);
    other.editor.destroy();
  }
});

const text = "alpha bravo charlie";
const table = (content: string) =>
  parseBlock({
    content: {
      rows: [{ cells: [{ content, type: "tableCell" }] }],
      type: "tableContent",
    },
    id: "table",
    type: "table",
  });
const sources = {
  cell: table(text),
  code: parseBlock({ content: text, id: "code", type: "codeBlock" }),
  heading: parseBlock({ content: text, id: "heading", type: "heading" }),
  item: item(text),
  "nested item": item("Parent", [item(text)]),
  paragraph: line(text),
  quote: parseBlock({ content: text, id: "quote", type: "quote" }),
};
describe.each(Object.entries(sources))("from a %s", (_name, source) => {
  test.each([
    ["a word", 6, 11],
    ["a whole line", 0, text.length],
  ])("%s joins the line where it is pasted or dropped", (_, start, end) => {
    const copied = text.slice(start, end);
    let data: Record<string, string> = {};
    for (const target of [line("delta echo"), table("delta echo")]) {
      const { editor } = open([source, { ...target, id: "target" }]);
      select(editor, text, text);
      const { from } = editor.state.selection;
      editor.commands.setTextSelection({ from: from + start, to: from + end });
      data = clipboard(editor, "copy");
      const { slice } = editor.view.serializeForClipboard(
        editor.state.selection.content(),
      );

      select(editor, "delta echo", "delta echo");
      const at = editor.state.selection.from + 6;
      editor.commands.setTextSelection(at);
      // What ProseMirror does with a drop.
      const dropped = editor.state.tr.replaceRange(at, at, slice).doc;
      dropped.check();
      clipboard(editor, "paste", data);
      for (const doc of [dropped, editor.state.doc]) {
        expect(doc.childCount).toBe(2);
        expect(doc.lastChild?.textContent).toBe(`delta ${copied}echo`);
      }
      editor.destroy();
    }
    const { editor } = open([line("")]);
    editor.commands.setTextSelection(2);
    clipboard(editor, "paste", data);
    expect(editor.state.doc.childCount).toBe(1);
    expect(editor.state.doc.textContent).toBe(copied);
    editor.destroy();
  });
});

const empty = {
  bullet: parseBlock({ content: "", id: "b", type: "bulletListItem" }),
  cell: table(""),
  checkbox: parseBlock({ content: "", id: "check", type: "checkListItem" }),
  heading: parseBlock({ content: "", id: "h", type: "heading" }),
  line: line(""),
  quote: parseBlock({ content: "", id: "q", type: "quote" }),
};
/** Copy from one kind of line, paste on an empty one, and say what that is. */
function land(
  from: DocumentBlock,
  to: DocumentBlock,
  start = 0,
  end = text.length,
  words = text,
) {
  const copy = open([from]);
  select(copy.editor, words, words);
  const at = copy.editor.state.selection.from;
  copy.editor.commands.setTextSelection({ from: at + start, to: at + end });
  const data = clipboard(copy.editor, "copy");
  copy.editor.destroy();
  const { editor } = open([to]);
  let caret = 0;
  editor.state.doc.descendants((node, position) => {
    if (node.isTextblock) caret = position + 1;
  });
  editor.commands.setTextSelection(caret);
  clipboard(editor, "paste", data);
  editor.state.doc.check();
  const { type } = decodeBlocks(editor.state.doc)[0] ?? {};
  const blocks = editor.state.doc.childCount;
  const written = editor.state.doc.textContent;
  editor.destroy();
  return { blocks, data, type, written };
}

describe.each(Object.entries(sources))("pasting from a %s", (name, source) => {
  test.each(Object.entries(empty))(
    "a part takes the kind of an empty %s",
    (_, target) => {
      const pasted = land(source, target, 6, 11);
      expect(pasted).toMatchObject({
        blocks: 1,
        type: target.type,
        written: "bravo",
      });
      expect(pasted.data["text/plain"]).toBe("bravo");
    },
  );

  test("a whole line brings its kind only to a line of ordinary text", () => {
    // The text of a cell is no kind of line.
    const kinds: Record<string, string> = {
      cell: "paragraph",
      "nested item": "bulletListItem",
    };
    const { line: ordinary, ...others } = empty;
    expect(land(source, ordinary)).toMatchObject({
      blocks: 1,
      type: kinds[name] ?? source.type,
      written: text,
    });
    for (const target of Object.values(others))
      expect(land(source, target)).toMatchObject({
        blocks: 1,
        type: target.type,
        written: text,
      });
  });
});

test("several lines of code stay code, and one line of it is text", () => {
  const code = "if (ready) {\n  start();\n}";
  const { editor } = open([
    parseBlock({ content: code, id: "code", type: "codeBlock" }),
    line(""),
  ]);
  const paste = (from: number, to: number) => {
    editor.commands.setTextSelection({ from: 2 + from, to: 2 + to });
    const data = clipboard(editor, "copy");
    editor.commands.setTextSelection(editor.state.doc.content.size - 2);
    clipboard(editor, "paste", data);
    const pasted = decodeBlocks(editor.state.doc)[1];
    editor.commands.undo();
    return pasted;
  };
  expect(paste(0, code.length - 2)).toMatchObject({
    content: code.slice(0, -2),
    type: "codeBlock",
  });
  expect(paste(15, 23)).toMatchObject({
    content: [{ text: "start();" }],
    type: "paragraph",
  });
  editor.destroy();
});

test("several lines of code take the place of an empty bullet", () => {
  const content = "if (ready) {\n  start();\n}";
  const code = parseBlock({ content, id: "code", type: "codeBlock" });
  for (const end of [content.length, content.length - 2])
    expect(land(code, empty.bullet, 0, end, content)).toMatchObject({
      blocks: 1,
      type: "codeBlock",
      written: content.slice(0, end),
    });
});

test("a whole table that is copied stays a block of its own", () => {
  const { editor } = open([table("Cell"), line("After")]);
  editor.commands.setNodeSelection(1);
  const data = clipboard(editor, "copy");
  editor.destroy();
  const other = open([line("")]);
  other.editor.commands.setTextSelection(2);
  clipboard(other.editor, "paste", data);
  expect(decodeBlocks(other.editor.state.doc)).toMatchObject([
    { type: "table" },
  ]);
  other.editor.destroy();
});

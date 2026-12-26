// @vitest-environment jsdom

import { TextSelection } from "@tiptap/pm/state";
import { expect, test } from "vitest";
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

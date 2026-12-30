// @vitest-environment jsdom

import type { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { fromTiptapDocument } from "../serialization/tiptap";
import { type DocumentBlock, testDocument } from "../testing/contract";
import { blockPresentationExtensions } from "../ui/block-presentation";
import { toggleTextMark } from "./commands";
import { createEditor } from "./editor";
import { blockAt } from "./identity";
import { defaultSlashItems, setSlashItems } from "./slash-items";
import { changeBlockType, setBlockProperties, setTextColor } from "./writing";

// Yjs puts changes within half a second together. Here no time passes at all.
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"] }));
const editors: Editor[] = [];
afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
  vi.useRealTimers();
});

function open(blocks: DocumentBlock[]) {
  const element = document.createElement("div");
  document.body.append(element);
  const editor = createEditor({
    definition: testDocument,
    element,
    extensions: blockPresentationExtensions(),
    initialBlocks: blocks,
  });
  editor.on("destroy", () => element.remove());
  editors.push(editor);
  editor.view.setProps({ handleScrollToSelection: () => true });
  setSlashItems(editor, {
    enabled: true,
    items: defaultSlashItems(testDocument),
  });
  return editor;
}

const note = (): DocumentBlock[] => [
  { content: "Some words", id: "text", type: "paragraph" },
  { content: "Milk", id: "task", type: "checkListItem" },
  { content: "let a\nlet b", id: "code", type: "codeBlock" },
  {
    content: {
      rows: [{ cells: [{ content: "A", type: "tableCell" }] }],
      type: "tableContent",
    },
    id: "table",
    type: "table",
  },
];

const blocks = (editor: Editor) =>
  fromTiptapDocument(testDocument, editor.state.doc);

/** Select the text of a block, or put the cursor at one end of it. */
function select(editor: Editor, id: string, at: "all" | "start" | "end") {
  const { doc, tr } = editor.state;
  const { node, pos } = blockAt(doc, id);
  const start = TextSelection.near(doc.resolve(pos + 1)).from;
  const end = start + (node.firstChild?.textContent.length ?? 0);
  editor.view.dispatch(
    tr.setSelection(
      TextSelection.create(
        doc,
        at === "end" ? end : start,
        at === "start" ? start : end,
      ),
    ),
  );
}

function press(editor: Editor, key: string, options: KeyboardEventInit = {}) {
  editor.view.dom.dispatchEvent(
    new KeyboardEvent("keydown", {
      bubbles: true,
      cancelable: true,
      key,
      ...options,
    }),
  );
}

function type(editor: Editor, text: string) {
  for (const letter of text) {
    const { from, to } = editor.state.selection;
    const insert = () => editor.state.tr.insertText(letter);
    const handled = editor.view.someProp("handleTextInput", (handle) =>
      handle(editor.view, from, to, letter, insert),
    );
    if (!handled) editor.view.dispatch(insert());
  }
}

/** What the browser does with Ctrl+V and Ctrl+X. */
function clipboard(editor: Editor, name: "cut" | "paste", text = "") {
  editor.view.dom.dispatchEvent(
    Object.assign(new Event(name, { bubbles: true, cancelable: true }), {
      clipboardData: {
        clearData: () => {},
        files: [],
        getData: (kind: string) => (kind === "text/plain" ? text : ""),
        setData: () => {},
      },
    }),
  );
}

const ctrl = { ctrlKey: true };

const actions: Record<string, ((editor: Editor) => void)[]> = {
  "alignment, then color of a block": [
    ({ state, view }) => {
      const tr = setBlockProperties(state, { textAlignment: "center" });
      if (tr) view.dispatch(tr);
    },
    ({ state, view }) => {
      const tr = setBlockProperties(state, { textColor: "red" });
      if (tr) view.dispatch(tr);
    },
  ],
  "bold and italic with the keyboard": [
    (editor) => press(editor, "b", ctrl),
    (editor) => press(editor, "i", ctrl),
  ],
  "color and highlight of text": [
    ({ state, view }) => {
      const tr = setTextColor(state, "textColor", "red");
      if (tr) view.dispatch(tr);
    },
    ({ state, view }) => {
      const tr = setTextColor(state, "backgroundColor", "blue");
      if (tr) view.dispatch(tr);
    },
  ],
  "formats from the toolbar": [
    ({ state, view }) => {
      const tr = toggleTextMark(state, "strike");
      if (tr) view.dispatch(tr);
    },
    ({ state, view }) => {
      const tr = toggleTextMark(state, "code");
      if (tr) view.dispatch(tr);
    },
  ],
  "paste, paste and cut": [
    (editor) => {
      select(editor, "text", "end");
      clipboard(editor, "paste", " more");
    },
    (editor) => clipboard(editor, "paste", " again"),
    (editor) => {
      select(editor, "text", "all");
      clipboard(editor, "cut");
    },
  ],
  "rows that Tab adds to a table": [
    (editor) => {
      select(editor, "table", "end");
      press(editor, "Tab");
    },
    (editor) => press(editor, "Tab"),
  ],
  "the box of a task, then Ctrl+Enter": [
    ({ view }) =>
      view.dom
        .querySelector<HTMLInputElement>(
          '[data-block-id="task"] input[type="checkbox"]',
        )
        ?.click(),
    (editor) => {
      select(editor, "task", "end");
      press(editor, "Enter", ctrl);
    },
  ],
  "the indentation of code": [
    (editor) => {
      select(editor, "code", "all");
      press(editor, "Tab");
    },
    (editor) => press(editor, "Tab"),
    (editor) => press(editor, "Tab", { shiftKey: true }),
  ],
  "types of a block": [
    ({ state, view }) => {
      const tr = changeBlockType(state, "quote");
      if (tr) view.dispatch(tr);
    },
    ({ state, view }) => {
      const tr = changeBlockType(state, "heading", { level: 2 });
      if (tr) view.dispatch(tr);
    },
  ],
};

test.each(Object.entries(actions))(
  "one undo takes back one action, however quick: %s",
  (_name, steps) => {
    const editor = open(note());
    select(editor, "text", "all");
    const seen = steps.map((act) => {
      const before = blocks(editor);
      act(editor);
      expect(blocks(editor)).not.toEqual(before);
      return before;
    });
    for (const before of seen.reverse()) {
      expect(editor.commands.undo()).toBe(true);
      expect(blocks(editor)).toEqual(before);
    }
    expect(editor.can().undo()).toBe(false);
  },
);

test("a choice in the slash menu is apart from the words around it", () => {
  const editor = open([{ id: "text", type: "paragraph" }]);
  // The menu only opens in the editor that has the focus.
  editor.view.focus();
  select(editor, "text", "start");
  type(editor, "/quote");
  press(editor, "Enter");
  type(editor, "Words");
  const expected = [
    { content: [], type: "quote" },
    { content: [{ text: "/quote", type: "text" }], type: "paragraph" },
    { content: [], type: "paragraph" },
  ];
  for (const block of expected) {
    editor.commands.undo();
    expect(blocks(editor)).toMatchObject([block]);
  }
});

test("a type for several blocks is one action", () => {
  const editor = open([
    { content: "One", id: "one", type: "paragraph" },
    { content: "Two", id: "two", type: "paragraph" },
  ]);
  const before = blocks(editor);
  const { doc, tr } = editor.state;
  editor.view.dispatch(
    tr.setSelection(TextSelection.create(doc, 2, doc.content.size - 2)),
  );
  press(editor, "&", {
    code: "Digit7",
    ctrlKey: true,
    keyCode: 55,
    shiftKey: true,
  });
  expect(blocks(editor).map((block) => block.type)).toEqual([
    "numberedListItem",
    "numberedListItem",
  ]);
  editor.commands.undo();
  expect(blocks(editor)).toEqual(before);
});

test("quick typing stays one step, also when Enter or Backspace changes a type", () => {
  const editor = open([{ id: "text", type: "bulletListItem" }]);
  const before = blocks(editor);
  select(editor, "text", "start");
  type(editor, "One");
  press(editor, "Enter");
  press(editor, "Enter");
  type(editor, "Two");
  expect(blocks(editor).map((block) => block.type)).toEqual([
    "bulletListItem",
    "paragraph",
  ]);
  select(editor, "text", "start");
  press(editor, "Backspace");
  type(editor, "And ");
  expect(blocks(editor)[0]?.type).toBe("paragraph");
  editor.commands.undo();
  expect(blocks(editor)).toEqual(before);
});

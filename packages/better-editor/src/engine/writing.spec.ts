// @vitest-environment jsdom

import { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { expect, test, vi } from "vitest";
import { clipboardText } from "../serialization/clipboard";
import { fromTiptapDocument } from "../serialization/tiptap";
import {
  type DocumentBlock,
  parseBlock,
  testDocument,
} from "../testing/contract";
import { testDocumentExtensions } from "../testing/extensions";
import { tableCells } from "../testing/table";
import { blockPresentationExtensions } from "../ui/block-presentation";
import { selectedBlock } from "./commands";
import { openPrivateDocument } from "./editor";
import { blockAt, identityExtension } from "./identity";
import { keysExtension } from "./keys";
import { BlockSelection } from "./selection";
import { defaultSlashItems, setSlashItems } from "./slash-items";
import { slashKey, suggestionExtension } from "./suggestions";
import { toggleExtension } from "./toggle";
import {
  canChangeBlockType,
  changeBlockType,
  moveSelectedBlock,
  removeSelectedBlock,
  setBlockProperties,
  setTextColor,
} from "./writing";
import { writingExtension } from "./writing-extension";

function setup(
  blocks: DocumentBlock[] = [parseBlock({ id: "a", type: "paragraph" })],
) {
  let id = 0;
  const createId = () => `fresh-${++id}`;
  const element = document.createElement("div");
  document.body.append(element);
  const shared = openPrivateDocument(testDocument, blocks);
  const editor = new Editor({
    content: shared.content,
    // Transaction tests have no browser layout. Real-route tests exercise scrolling.
    editorProps: { handleScrollToSelection: () => true },
    element,
    extensions: [
      ...testDocumentExtensions().filter(
        (item) => item.name !== "betterEditorBlock",
      ),
      ...blockPresentationExtensions(),
      shared.collaboration,
      keysExtension(createId),
      identityExtension(createId),
      writingExtension(createId),
      suggestionExtension(),
      toggleExtension,
    ],
  });
  editor.on("destroy", () => element.remove());
  setSlashItems(editor, {
    enabled: true,
    items: defaultSlashItems(testDocument),
  });
  editor.view.focus();
  const key = (key: string, options: KeyboardEventInit = {}) =>
    editor.view.dom.dispatchEvent(
      new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key,
        ...options,
      }),
    );
  const text = (text: string) => {
    for (const char of text) {
      const { from, to } = editor.state.selection;
      const handled = editor.view.someProp("handleTextInput", (handler) =>
        handler(editor.view, from, to, char, () =>
          editor.state.tr.insertText(char),
        ),
      );
      if (!handled) editor.view.dispatch(editor.state.tr.insertText(char));
    }
  };
  const blocksNow = () => fromTiptapDocument(testDocument, editor.state.doc);
  return { blocks: blocksNow, createId, editor, key, text };
}

test("slash filtering and keyboard selection keep the block identity", () => {
  const { editor, text, key, blocks } = setup();
  try {
    text("/heading 4");
    expect(slashKey.getState(editor.state)?.query).toBe("heading 4");
    key("Enter");
    expect(blocks()).toMatchObject([
      {
        id: "a",
        props: { level: 4 },
        type: "heading",
      },
    ]);
    expect(editor.state.doc.textContent).toBe("");
    key("Enter");
    expect(blocks().map((block) => [block.id, block.type])).toEqual([
      ["a", "heading"],
      ["fresh-1", "paragraph"],
    ]);
    text("/quote");
    key("Escape");
    key("Enter");
    expect(editor.state.doc.textContent).toContain("/quote");
  } finally {
    editor.destroy();
  }
});

test("input rules and list exit preserve nested writing and checked state", () => {
  const { editor, text, key, blocks } = setup();
  try {
    text("[x] ");
    expect(blocks()[0]).toMatchObject({
      id: "a",
      props: { checked: true },
      type: "checkListItem",
    });
    text("Completed");
    key("Enter");
    expect(blocks()[1]).toMatchObject({
      id: "fresh-1",
      type: "checkListItem",
    });
    expect(blocks()[1]?.props).not.toMatchObject({ checked: true });
    key("Enter");
    expect(blocks()[1]).toMatchObject({ id: "fresh-1", type: "paragraph" });
    text("### ");
    expect(blocks()[1]).toMatchObject({ props: { level: 3 }, type: "heading" });
    text("Heading");
    key("Enter");
    text("**bold**");
    expect(JSON.stringify(blocks()[2])).toContain('"bold":true');
  } finally {
    editor.destroy();
  }
});

test("code tabs and table keys never split or nest their containing block", () => {
  const { editor, key, text, blocks } = setup([
    parseBlock({ content: "", id: "code", type: "codeBlock" }),
    parseBlock({
      content: {
        rows: [{ cells: tableCells("First", "Second") }],
        type: "tableContent",
      },
      id: "table",
      type: "table",
    }),
  ]);
  try {
    key("Tab");
    text("const a = 1;");
    key("Enter");
    text("// [[literal]]");
    expect(blocks()[0]).toMatchObject({
      content: "\tconst a = 1;\n// [[literal]]",
      id: "code",
    });
    const table = blockAt(editor.state.doc, "table");
    editor.view.dispatch(
      editor.state.tr.setSelection(
        TextSelection.create(editor.state.doc, table.pos + 5),
      ),
    );
    key("Enter");
    key("Tab");
    text("edited ");
    expect(blocks()).toHaveLength(2);
    expect(blocks()[1]).toMatchObject({
      content: {
        rows: [
          {
            cells: [
              {
                content: [{ styles: {}, text: "\nFirst", type: "text" }],
                type: "tableCell",
              },
              {
                content: [{ styles: {}, text: "edited ", type: "text" }],
                type: "tableCell",
              },
            ],
          },
        ],
      },
      id: "table",
    });
  } finally {
    editor.destroy();
  }
});

test("block changes, colors, and moves preserve descendants and citation targets", () => {
  const citation = { label: "Citation", page: 12, source: "book" };
  const { editor, blocks } = setup([
    parseBlock({
      children: [{ content: "Keep child", id: "child", type: "paragraph" }],
      content: [
        { styles: { bold: true }, text: "Writing", type: "text" },
        { props: citation, type: "citation" },
      ],
      id: "a",
      props: { backgroundColor: "yellow" },
      type: "paragraph",
    }),
    parseBlock({ content: "Second", id: "b", type: "paragraph" }),
  ]);
  try {
    const tr = changeBlockType(editor.state, "heading", { level: 6 });
    expect(tr).not.toBeNull();
    if (tr) editor.view.dispatch(tr);
    editor.view.dispatch(
      editor.state.tr.setSelection(
        TextSelection.create(editor.state.doc, 2, 10),
      ),
    );
    const color = setTextColor(editor.state, "textColor", "purple");
    if (color) editor.view.dispatch(color);
    const align = setBlockProperties(editor.state, {
      textAlignment: "justify",
    });
    if (align) editor.view.dispatch(align);
    expect(changeBlockType(editor.state, "codeBlock")).toBeNull();
    const move = moveSelectedBlock(editor.state, 1);
    if (move) editor.view.dispatch(move);
    expect(blocks().map((block) => block.id)).toEqual(["b", "a"]);
    expect(blocks()[1]).toMatchObject({
      children: [{ id: "child" }],
      content: [
        { styles: { bold: true, textColor: "purple" } },
        { props: citation, type: "citation" },
      ],
      id: "a",
      props: { backgroundColor: "yellow", level: 6, textAlignment: "justify" },
      type: "heading",
    });
    const child = blockAt(editor.state.doc, "child");
    editor.view.dispatch(
      editor.state.tr.setSelection(
        BlockSelection.at(editor.state.doc, child.pos),
      ),
    );
    expect(selectedBlock(editor.state)).toMatchObject({
      id: "child",
      parentId: "a",
    });
    const remove = removeSelectedBlock(editor.state, () => "new");
    if (remove) editor.view.dispatch(remove);
    expect(blocks()).toHaveLength(2);
    expect(blocks()[1]?.children).toBeUndefined();
  } finally {
    editor.destroy();
  }
});

test("checkboxes commit once; collapsed state does not enter the document or clipboard", () => {
  const { editor, blocks } = setup([
    parseBlock({ content: "Task", id: "check", type: "checkListItem" }),
    parseBlock({
      children: [{ content: "Hidden writing", id: "child", type: "paragraph" }],
      content: "Details",
      id: "toggle",
      type: "toggleListItem",
    }),
  ]);
  try {
    const check = editor.view.dom.querySelector<HTMLInputElement>(
      'input[type="checkbox"]',
    );
    check?.click();
    expect(blocks()[0]).toMatchObject({
      id: "check",
      props: { checked: true },
    });
    const before = blocks();
    const toggle = editor.view.dom.querySelector<HTMLButtonElement>(
      '[data-block-id="toggle"] button[aria-label="Collapse content"]',
    );
    toggle?.click();
    expect(
      editor.view.dom
        .querySelector('[data-block-id="toggle"]')
        ?.getAttribute("data-collapsed"),
    ).toBe("true");
    expect(blocks()).toEqual(before);
    expect(editor.getHTML()).not.toContain("data-better-editor-block-controls");
    expect(editor.getHTML()).toContain("Hidden writing");
  } finally {
    editor.destroy();
  }
});

test("joining different text block types keeps the first ID and both child trees", () => {
  const { editor, key, blocks } = setup([
    parseBlock({
      children: [
        { content: "First child", id: "first-child", type: "paragraph" },
      ],
      content: "Title",
      id: "heading",
      type: "heading",
    }),
    parseBlock({
      children: [
        { content: "Second child", id: "second-child", type: "paragraph" },
      ],
      content: "Writing",
      id: "paragraph",
      type: "paragraph",
    }),
  ]);
  try {
    const target = blockAt(editor.state.doc, "paragraph");
    editor.view.dispatch(
      editor.state.tr.setSelection(
        TextSelection.create(editor.state.doc, target.pos + 2),
      ),
    );
    key("Backspace");
    expect(blocks()).toHaveLength(1);
    expect(blocks()[0]).toMatchObject({
      children: [{ id: "first-child" }, { id: "second-child" }],
      content: [{ text: "TitleWriting" }],
      id: "heading",
      type: "heading",
    });
    key("z", { ctrlKey: true });
    expect(blocks().map((block) => block.id)).toEqual(["heading", "paragraph"]);
  } finally {
    editor.destroy();
  }
});

test("composition leaves Enter and Tab to the native input method", () => {
  const { editor, key, blocks } = setup();
  try {
    Object.defineProperty(editor.view, "composing", {
      configurable: true,
      value: true,
    });
    const before = blocks();
    key("Enter", { isComposing: true });
    key("Tab", { isComposing: true });
    expect(blocks()).toEqual(before);
  } finally {
    editor.destroy();
  }
});

test("deleting the last block leaves a fresh writing position and undo restores the original tree", () => {
  const original = parseBlock({
    children: [
      { content: "Keep my child", id: "descendant", type: "paragraph" },
    ],
    content: "Keep me",
    id: "sole",
    type: "paragraph",
  });
  const { editor, createId, key, blocks } = setup([original]);
  try {
    const tr = removeSelectedBlock(editor.state, createId);
    expect(tr).not.toBeNull();
    if (tr) editor.view.dispatch(tr);
    expect(blocks()).toMatchObject([{ id: "fresh-1", type: "paragraph" }]);
    key("z", { ctrlKey: true });
    expect(blocks()).toMatchObject([
      {
        children: [{ id: "descendant" }],
        content: [{ text: "Keep me" }],
        id: "sole",
      },
    ]);
  } finally {
    editor.destroy();
  }
});

test("one Backspace clears a freshly typed list marker without inserting text", () => {
  const { editor, text, key, blocks } = setup();
  try {
    text("- ");
    expect(blocks()[0]?.type).toBe("bulletListItem");
    key("Backspace");
    expect(blocks()).toMatchObject([{ id: "a", type: "paragraph" }]);
    expect(editor.state.doc.textContent).toBe("");
    expect(selectedBlock(editor.state)?.id).toBe("a");
  } finally {
    editor.destroy();
  }
});

test("clearing a freshly typed number keeps the paragraph after a numbered item", () => {
  const { editor, text, key, blocks } = setup([
    parseBlock({ content: "First", id: "first", type: "numberedListItem" }),
    parseBlock({ id: "next", type: "paragraph" }),
  ]);
  try {
    const target = blockAt(editor.state.doc, "next");
    editor.commands.setTextSelection(target.pos + 2);
    text("2. ");
    expect(blocks()[1]?.type).toBe("numberedListItem");
    key("Backspace");
    expect(blocks()).toMatchObject([
      { id: "first", type: "numberedListItem" },
      { id: "next", type: "paragraph" },
    ]);
    expect(editor.state.doc.textContent).toBe("First");
    expect(selectedBlock(editor.state)?.id).toBe("next");
  } finally {
    editor.destroy();
  }
});

test.each([
  "bulletListItem",
  "numberedListItem",
  "checkListItem",
  "toggleListItem",
] as const)(
  "Backspace clears an empty nested %s while keeping its children and caret",
  (type) => {
    const { editor, key, blocks } = setup([
      parseBlock({
        children: [
          { content: "Previous", id: "previous", type },
          {
            children: [{ content: "Keep me", id: "child", type: "paragraph" }],
            id: "nested",
            type,
          },
        ],
        content: "Parent",
        id: "parent",
        type: "bulletListItem",
      }),
    ]);
    try {
      const target = blockAt(editor.state.doc, "nested");
      editor.commands.setTextSelection(target.pos + 2);
      key("Backspace");
      expect(blocks()).toMatchObject([
        {
          children: [
            { id: "previous", type },
            { children: [{ id: "child" }], id: "nested", type: "paragraph" },
          ],
          id: "parent",
        },
      ]);
      expect(editor.state.doc.textContent).toBe("ParentPreviousKeep me");
      expect(selectedBlock(editor.state)?.id).toBe("nested");
      expect(editor.state.selection.$from.parentOffset).toBe(0);
    } finally {
      editor.destroy();
    }
  },
);

test("Backspace reverses an input rule without changing the block identity or properties", () => {
  const { editor, text, key, blocks } = setup([
    parseBlock({
      id: "a",
      props: { backgroundColor: "yellow" },
      type: "paragraph",
    }),
  ]);
  try {
    text("## ");
    expect(blocks()[0]?.type).toBe("heading");
    key("Backspace");
    expect(blocks()[0]).toMatchObject({
      content: [{ text: "## " }],
      id: "a",
      props: { backgroundColor: "yellow" },
      type: "paragraph",
    });
  } finally {
    editor.destroy();
  }
});

test("Backspace at the start of a heading consumes the empty block above it", () => {
  const { editor, key, blocks } = setup([
    parseBlock({ id: "marker", type: "numberedListItem" }),
    parseBlock({
      children: [{ content: "Keep me", id: "child", type: "paragraph" }],
      content: "hello",
      id: "heading",
      props: { level: 2 },
      type: "heading",
    }),
  ]);
  try {
    const target = blockAt(editor.state.doc, "heading");
    editor.commands.setTextSelection(target.pos + 2);
    key("Backspace");
    expect(blocks()).toMatchObject([
      {
        children: [{ id: "child" }],
        content: [{ text: "hello" }],
        id: "heading",
        type: "heading",
      },
    ]);
    expect(selectedBlock(editor.state)?.id).toBe("heading");
    expect(editor.state.selection.$from.parentOffset).toBe(0);
    key("z", { ctrlKey: true });
    expect(blocks().map((block) => [block.id, block.type])).toEqual([
      ["marker", "numberedListItem"],
      ["heading", "heading"],
    ]);
  } finally {
    editor.destroy();
  }
});

test("Backspace slides a heading up over empty paragraphs one block at a time", () => {
  const { editor, key, blocks } = setup([
    parseBlock({ id: "first", type: "paragraph" }),
    parseBlock({ id: "second", type: "paragraph" }),
    parseBlock({ id: "third", type: "paragraph" }),
    parseBlock({
      content: "hello",
      id: "heading",
      props: { level: 2 },
      type: "heading",
    }),
  ]);
  try {
    const target = blockAt(editor.state.doc, "heading");
    editor.commands.setTextSelection(target.pos + 2);
    const names = ["first", "second", "third"];
    for (let step = 0; step < 3; step++) {
      key("Backspace");
      expect(blocks().map((block) => [block.id, block.type])).toEqual([
        ...names.slice(0, 2 - step).map((id) => [id, "paragraph"]),
        ["heading", "heading"],
      ]);
      expect(selectedBlock(editor.state)?.id).toBe("heading");
      expect(editor.state.selection.$from.parentOffset).toBe(0);
    }
    key("Backspace");
    expect(blocks()).toMatchObject([
      { content: [{ text: "hello" }], id: "heading", type: "paragraph" },
    ]);
  } finally {
    editor.destroy();
  }
});

test("Backspace merges into an empty container above instead of consuming it", () => {
  const { editor, key, blocks } = setup([
    parseBlock({
      children: [{ content: "Child", id: "child", type: "paragraph" }],
      id: "empty",
      type: "toggleListItem",
    }),
    parseBlock({
      content: "hello",
      id: "heading",
      props: { level: 2 },
      type: "heading",
    }),
  ]);
  try {
    const target = blockAt(editor.state.doc, "heading");
    editor.commands.setTextSelection(target.pos + 2);
    key("Backspace");
    expect(blocks()).toMatchObject([
      {
        children: [{ id: "child" }],
        content: [{ text: "hello" }],
        id: "empty",
        type: "toggleListItem",
      },
    ]);
  } finally {
    editor.destroy();
  }
});

test("Backspace at the start of a quote appends its text to the paragraph above", () => {
  const { editor, key, blocks } = setup([
    parseBlock({ content: "Above", id: "above", type: "paragraph" }),
    parseBlock({ content: "Quoted", id: "quote", type: "quote" }),
  ]);
  try {
    const target = blockAt(editor.state.doc, "quote");
    editor.commands.setTextSelection(target.pos + 2);
    key("Backspace");
    expect(blocks()).toMatchObject([
      { content: [{ text: "AboveQuoted" }], id: "above", type: "paragraph" },
    ]);
    expect(selectedBlock(editor.state)?.id).toBe("above");
    expect(editor.state.selection.$from.parentOffset).toBe("Above".length);
  } finally {
    editor.destroy();
  }
});

test("Backspace at the start of a leading heading still turns it into a paragraph", () => {
  const { editor, key, blocks } = setup([
    parseBlock({
      content: "hello",
      id: "heading",
      props: { level: 2 },
      type: "heading",
    }),
  ]);
  try {
    editor.commands.setTextSelection(2);
    key("Backspace");
    expect(blocks()).toMatchObject([
      { content: [{ text: "hello" }], id: "heading", type: "paragraph" },
    ]);
  } finally {
    editor.destroy();
  }
});

test("Backspace at a heading start after a divider preserves both blocks", () => {
  const { editor, key, blocks } = setup([
    parseBlock({ id: "divider", type: "divider" }),
    parseBlock({ content: "hello", id: "heading", type: "heading" }),
  ]);
  try {
    const target = blockAt(editor.state.doc, "heading");
    editor.commands.setTextSelection(target.pos + 2);
    key("Backspace");
    expect(blocks()).toMatchObject([
      { id: "divider", type: "divider" },
      { content: [{ text: "hello" }], id: "heading", type: "paragraph" },
    ]);
    expect(selectedBlock(editor.state)?.id).toBe("heading");
    expect(editor.state.selection.$from.parentOffset).toBe(0);
  } finally {
    editor.destroy();
  }
});

test("turning a selected list range into numbered items preserves every identity and child", () => {
  const fixture = setup([
    parseBlock({
      children: [{ content: "Nested", id: "child", type: "paragraph" }],
      content: "One",
      id: "a",
      type: "bulletListItem",
    }),
    parseBlock({ content: "Two", id: "b", type: "bulletListItem" }),
  ]);
  const { editor, blocks } = fixture;
  editor.view.dispatch(
    editor.state.tr.setSelection(
      TextSelection.create(
        editor.state.doc,
        2,
        blockAt(editor.state.doc, "b").pos + 4,
      ),
    ),
  );
  const tr = changeBlockType(editor.state, "numberedListItem");
  expect(tr).not.toBeNull();
  if (tr) editor.view.dispatch(tr);
  expect(blocks().map(({ id, type }) => ({ id, type }))).toEqual([
    { id: "a", type: "numberedListItem" },
    { id: "b", type: "numberedListItem" },
  ]);
  expect(blocks()[0]?.children?.[0]?.id).toBe("child");
  expect(
    blocks().map((block) =>
      block.type === "numberedListItem" ? block.props?.start : undefined,
    ),
  ).toEqual([undefined, undefined]);
  expect(editor.state.selection.empty).toBe(false);
  expect(clipboardText(editor.state.selection.content().content)).toMatch(
    /1\. One[\s\S]*2\. Tw/,
  );
  editor.destroy();
});

test("empty non-paragraph blocks accept new Markdown shortcuts without losing identity", () => {
  for (const type of [
    "heading",
    "bulletListItem",
    "numberedListItem",
    "quote",
  ] as const) {
    const { editor, text, blocks } = setup([
      parseBlock({ content: [], id: "a", type }),
    ]);
    text("## ");
    expect(blocks()[0]).toMatchObject({
      id: "a",
      props: { level: 2 },
      type: "heading",
    });
    text("- ");
    expect(blocks()[0]).toMatchObject({ id: "a", type: "bulletListItem" });
    editor.destroy();
  }
});

test("divider shortcut leaves a writable paragraph and table cells keep literal Markdown", () => {
  const first = setup();
  first.text("---");
  first.text("After divider");
  expect(first.blocks().map((block) => block.type)).toEqual([
    "divider",
    "paragraph",
  ]);
  expect(first.blocks()[1]?.content).toMatchObject([{ text: "After divider" }]);
  first.editor.destroy();
  const table = setup([
    parseBlock({
      content: { rows: [{ cells: tableCells("") }], type: "tableContent" },
      id: "table",
      type: "table",
    }),
  ]);
  const pos = table.editor.state.doc.resolve(5);
  table.editor.view.dispatch(
    table.editor.state.tr.setSelection(TextSelection.near(pos)),
  );
  table.text("- ");
  expect(table.editor.state.doc.textContent).toBe("- ");
  table.editor.destroy();
});

test("turning an empty block into a table puts typing in its first cell", () => {
  const { editor, text, blocks } = setup();
  const tr = changeBlockType(editor.state, "table");
  if (!tr) throw new Error("Expected a table conversion");
  editor.view.dispatch(tr);
  expect(editor.state.selection.$from.parent.type.name).toBe("tableParagraph");
  text("First cell");
  expect(blocks()[0]?.type).toBe("table");
  expect(editor.state.doc.textContent).toBe("First cell");
  editor.destroy();
});

test("the add-block picker opens on empty content without inserting a slash and cancels cleanly", () => {
  const { editor, key, text, blocks } = setup();
  editor.view.dispatch(editor.state.tr.setMeta(slashKey, { open: true }));
  expect(slashKey.getState(editor.state)?.query).toBe("");
  expect(editor.state.doc.textContent).toBe("");
  key("Escape");
  expect(slashKey.getState(editor.state)).toBeNull();
  expect(editor.state.doc.textContent).toBe("");
  editor.view.dispatch(editor.state.tr.setMeta(slashKey, { open: true }));
  text("bullet");
  key("Enter");
  expect(blocks()[0]).toMatchObject({ id: "a", type: "bulletListItem" });
  expect(editor.state.doc.textContent).toBe("");
  expect(slashKey.getState(editor.state)).toBeNull();
  editor.destroy();
});

test("block type capabilities inspect selected content without transactions or full document scans", () => {
  const { editor } = setup(
    Array.from({ length: 1000 }, (_, i) =>
      parseBlock({ content: "Text", id: `p-${i}`, type: "paragraph" }),
    ),
  );
  try {
    const scan = vi.spyOn(editor.state.doc, "descendants");
    const transaction = vi.spyOn(editor.state, "tr", "get");
    expect(canChangeBlockType(editor.state, "heading", { level: 2 })).toBe(
      true,
    );
    expect(canChangeBlockType(editor.state, "codeBlock")).toBe(true);
    expect(canChangeBlockType(editor.state, "divider")).toBe(false);
    expect(canChangeBlockType(editor.state, "heading", { level: 9 })).toBe(
      false,
    );
    expect(scan).not.toHaveBeenCalled();
    expect(transaction).not.toHaveBeenCalled();
    scan.mockRestore();
    transaction.mockRestore();
  } finally {
    editor.destroy();
  }
});

test.each([
  "paragraph",
  "bulletListItem",
  "numberedListItem",
  "checkListItem",
  "heading",
  "quote",
])("Enter splits %s with descendants following the right sibling", (type) => {
  for (const offset of [0, 3, 6]) {
    const child = parseBlock({
      children: [
        parseBlock({ content: "deep", id: "grandchild", type: "paragraph" }),
      ],
      content: "nested",
      id: "child",
      type: "paragraph",
    });
    const { editor, key } = setup([
      parseBlock({ children: [child], content: "abcdef", id: "parent", type }),
    ]);
    const originalChildren = fromTiptapDocument(
      testDocument,
      editor.state.doc,
    )[0]?.children;
    try {
      editor.view.dispatch(
        editor.state.tr.setSelection(
          TextSelection.create(editor.state.doc, 2 + offset),
        ),
      );
      key("Enter");
      const blocks = fromTiptapDocument(testDocument, editor.state.doc);
      expect(blocks.map((block) => block.id)).toEqual(["parent", "fresh-1"]);
      expect(blocks[0]?.children).toBeUndefined();
      expect(blocks[1]?.children).toEqual(originalChildren);
      expect(editor.state.doc.child(0).firstChild?.textContent).toBe(
        "abcdef".slice(0, offset),
      );
      expect(editor.state.doc.child(1).firstChild?.textContent).toBe(
        "abcdef".slice(offset),
      );
      expect(selectedBlock(editor.state)?.id).toBe("fresh-1");
    } finally {
      editor.destroy();
    }
  }
});

test("two Enters in the middle of a nested numbered list exit locally", () => {
  const { editor, key, blocks } = setup([
    parseBlock({
      children: [
        { content: "First", id: "first", type: "numberedListItem" },
        { content: "Following", id: "following", type: "numberedListItem" },
      ],
      id: "parent",
      type: "paragraph",
    }),
    parseBlock({ content: "Tail", id: "tail", type: "paragraph" }),
  ]);
  try {
    const first = blockAt(editor.state.doc, "first");
    editor.view.dispatch(
      editor.state.tr.setSelection(
        TextSelection.create(editor.state.doc, first.pos + 2 + "First".length),
      ),
    );
    key("Enter");
    key("Enter");
    expect(blocks().map((block) => block.id)).toEqual(["parent", "tail"]);
    expect(
      blocks()[0]?.children?.map(({ id, type }) => ({ id, type })),
    ).toEqual([
      { id: "first", type: "numberedListItem" },
      { id: "fresh-1", type: "paragraph" },
      { id: "following", type: "numberedListItem" },
    ]);
    expect(selectedBlock(editor.state)?.id).toBe("fresh-1");
  } finally {
    editor.destroy();
  }
});

test.each(["", "Second"])(
  "Backspace at the start of a nested numbered item stays local (%j)",
  (content) => {
    const { editor, key, blocks } = setup([
      parseBlock({
        children: [
          { content: "First", id: "first", type: "numberedListItem" },
          { content, id: "second", type: "numberedListItem" },
          { content: "Following", id: "following", type: "numberedListItem" },
        ],
        id: "parent",
        type: "paragraph",
      }),
      parseBlock({ content: "Tail", id: "tail", type: "paragraph" }),
    ]);
    try {
      const second = blockAt(editor.state.doc, "second");
      editor.view.dispatch(
        editor.state.tr.setSelection(
          TextSelection.create(editor.state.doc, second.pos + 2),
        ),
      );
      key("Backspace");
      expect(blocks().map((block) => block.id)).toEqual(["parent", "tail"]);
      expect(
        blocks()[0]?.children?.map(({ id, type }) => ({ id, type })),
      ).toEqual([
        { id: "first", type: "numberedListItem" },
        { id: "second", type: "paragraph" },
        { id: "following", type: "numberedListItem" },
      ]);
      expect(selectedBlock(editor.state)?.id).toBe("second");
    } finally {
      editor.destroy();
    }
  },
);

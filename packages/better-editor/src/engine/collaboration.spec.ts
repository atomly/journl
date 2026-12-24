// @vitest-environment jsdom

import { AllSelection } from "@tiptap/pm/state";
import { describe, expect, test } from "vitest";
import { parseBlock, testDocument } from "../testing/contract";
import { tableCells } from "../testing/table";
import {
  createCollaborativeDocument,
  diffCollaborationSnapshots,
  seedCollaborationState,
} from "./collaboration";
import { createCollaborativeEditor } from "./editor";
import { closeEditorHistory, TABLE_EXTENSION_META } from "./metadata";
import {
  applyTableEdit,
  resizeTableAxis,
  tableAxisSelection,
  tableContext,
} from "./table-actions";
import { tableExtensions } from "./table-schema";

test("a snapshot delta carries deletions and can be applied twice", () => {
  const server = createCollaborativeDocument({
    blocks: [
      parseBlock({ content: "Remove me", id: "removed", type: "paragraph" }),
      parseBlock({ content: "Keep me", id: "kept", type: "paragraph" }),
    ],
    definition: testDocument,
  });
  const before = server.snapshot();
  const reader = createCollaborativeDocument({
    definition: testDocument,
    update: before,
  });
  try {
    server.edit([{ id: "removed", type: "remove" }]);
    const update = diffCollaborationSnapshots(before, server.snapshot());
    reader.applyUpdate(update);
    reader.applyUpdate(update);
    expect(reader.blocks()).toEqual([
      expect.objectContaining({
        content: [expect.objectContaining({ text: "Keep me" })],
        id: "kept",
      }),
    ]);
  } finally {
    reader.destroy();
    server.destroy();
  }
});

describe("an edit to a paragraph changes only the letters that differ", () => {
  const fox = "The quick brown fox jumps over the lazy dog.";
  const textOf = (document: {
    blocks(): readonly { content?: unknown }[];
  }): string[] =>
    document
      .blocks()
      .map(({ content }) =>
        Array.isArray(content)
          ? content.map((run) => String(run.text ?? "")).join("")
          : "",
      );
  /** What two copies of one paragraph become after both edits. */
  function editBoth(
    content: unknown,
    first: { content: unknown },
    second: { content: unknown },
  ) {
    const seed = seedCollaborationState({
      blocks: [parseBlock({ content, id: "p", type: "paragraph" })],
      definition: testDocument,
    });
    const [a, b] = [first, second].map((data) => {
      const copy = createCollaborativeDocument({
        definition: testDocument,
        update: seed,
      });
      const {
        id,
        children: _,
        ...rest
      } = parseBlock({
        ...data,
        id: "p",
        type: "paragraph",
      });
      copy.edit([{ data: rest, id, type: "update" }]);
      return copy;
    });
    if (!a || !b) throw new Error("Expected two copies");
    a.applyUpdate(b.snapshot());
    b.applyUpdate(a.snapshot());
    expect(a.blocks()).toEqual(b.blocks());
    return a;
  }

  test("so two edits at both ends keep the middle once", () => {
    const merged = editBoth(
      fox,
      { content: `Look! ${fox} Again.` },
      { content: `Today: ${fox} Really.` },
    );
    const [text] = textOf(merged);
    expect(text?.split(fox)).toHaveLength(2);
    for (const added of ["Look! ", " Again.", "Today: ", " Really."])
      expect(text).toContain(added);
  });

  test("also in a long paragraph", () => {
    const long = Array.from({ length: 300 }, (_, i) => `word${i}`).join(" ");
    const [text] = textOf(
      editBoth(
        long,
        { content: `One ${long} two.` },
        { content: `Three ${long} four.` },
      ),
    );
    expect(text?.split(long)).toHaveLength(2);
    expect(text).toHaveLength(`One Three ${long} two. four.`.length);
  });

  test("and styles stay on their letters", () => {
    const bold = (text: string) => ({
      styles: { bold: true },
      text,
      type: "text",
    });
    const plain = (text: string) => ({ styles: {}, text, type: "text" });
    const merged = editBoth(
      [plain("One "), bold("two"), plain(" three 🙂 four")],
      {
        content: [plain("A One "), bold("two"), plain(" three 🙂 four end")],
      },
      { content: [plain("One "), bold("two more"), plain(" three 🙃 four")] },
    );
    expect(merged.blocks()).toEqual([
      expect.objectContaining({
        content: [
          plain("A One "),
          bold("two more"),
          expect.objectContaining({ styles: {} }),
        ],
      }),
    ]);
    expect(textOf(merged)[0]).toMatch(/^A One two more three 🙃 four end$/u);
  });
});

test("two editors merge concurrent typing in one block and keep local Undo separate", () => {
  const block = parseBlock({
    content: "Hello world",
    id: "paragraph",
    type: "paragraph",
  });
  const server = createCollaborativeDocument({
    blocks: [block],
    definition: testDocument,
  });
  const a = createCollaborativeDocument({
    definition: testDocument,
    update: server.snapshot(),
  });
  const b = createCollaborativeDocument({
    definition: testDocument,
    update: server.snapshot(),
  });
  const mount = (shared: typeof a) =>
    createCollaborativeEditor({
      document: shared,
      element: document.createElement("div"),
      extensions: [],
    });
  const first = mount(a);
  const second = mount(b);
  try {
    first.commands.insertContentAt(2, "Well, ");
    second.commands.insertContentAt(13, "!");
    server.applyUpdate(a.updateSince(server.stateVector()));
    server.applyUpdate(b.updateSince(server.stateVector()));
    a.applyUpdate(server.updateSince(a.stateVector()));
    b.applyUpdate(server.updateSince(b.stateVector()));
    expect(first.state.doc.textContent).toBe("Well, Hello world!");
    expect(second.state.doc.textContent).toBe("Well, Hello world!");
    expect(server.blocks()[0]?.id).toBe(block.id);
    expect(first.commands.undo()).toBe(true);
    expect(first.state.doc.textContent).toBe("Hello world!");
  } finally {
    first.destroy();
    second.destroy();
    a.destroy();
    b.destroy();
    server.destroy();
  }
});

test("the cursor stays in a block that a remote update rebuilt", () => {
  const server = createCollaborativeDocument({
    blocks: [
      parseBlock({
        content: "Shared line typed",
        id: "kept",
        type: "paragraph",
      }),
      parseBlock({ content: "Other line", id: "other", type: "paragraph" }),
    ],
    definition: testDocument,
  });
  const reader = createCollaborativeDocument({
    definition: testDocument,
    update: server.snapshot(),
  });
  const editor = createCollaborativeEditor({
    document: reader,
    element: document.createElement("div"),
    extensions: [],
  });
  try {
    const end = 2 + "Shared line typed".length;
    // The end of the first line.
    editor.commands.setTextSelection(end);
    // Someone rewrote the line, and the merge kept the typed word after it.
    // Two edits, so that Yjs makes a new node instead of changing the old one.
    const rebuild = (content: string) => {
      server.edit([{ id: "kept", type: "remove" }]);
      server.edit([
        {
          afterId: null,
          block: parseBlock({ content, id: "kept", type: "paragraph" }),
          parentId: null,
          type: "insert",
        },
      ]);
    };
    rebuild("A much longer rewritten line typed");
    reader.applyUpdate(server.updateSince(reader.stateVector()));
    editor.commands.insertContent("!");
    // Someone removed it, and the merge kept only the typed letters.
    rebuild(" typed!");
    reader.applyUpdate(server.updateSince(reader.stateVector()));
    editor.commands.insertContent("?");
    expect(reader.blocks().map((block) => block.content)).toEqual([
      [expect.objectContaining({ text: " typed!?" })],
      [expect.objectContaining({ text: "Other line" })],
    ]);
  } finally {
    editor.destroy();
    reader.destroy();
    server.destroy();
  }
});

test("concurrent first keystrokes in an empty paragraph share one text node", () => {
  const server = createCollaborativeDocument({
    blocks: [parseBlock({ id: "empty", type: "paragraph" })],
    definition: testDocument,
  });
  const snapshot = server.snapshot();
  const a = createCollaborativeDocument({
    definition: testDocument,
    update: snapshot,
  });
  const b = createCollaborativeDocument({
    definition: testDocument,
    update: snapshot,
  });
  const mount = (shared: typeof a) =>
    createCollaborativeEditor({
      document: shared,
      element: document.createElement("div"),
      extensions: [],
    });
  const first = mount(a);
  const second = mount(b);
  try {
    first.commands.insertContentAt(2, "A");
    second.commands.insertContentAt(2, "B");
    const base = server.stateVector();
    server.applyUpdate(a.updateSince(base));
    server.applyUpdate(b.updateSince(base));

    // Keep typing on the second client before it learns about the first one.
    second.commands.insertContentAt(3, "C");
    server.applyUpdate(b.updateSince(server.stateVector()));
    a.applyUpdate(server.updateSince(a.stateVector()));
    b.applyUpdate(server.updateSince(b.stateVector()));
    const actual = first.state.doc.textContent;
    expect(actual).toMatch(/^(ABC|BCA)$/);
    expect(second.state.doc.textContent).toBe(actual);
  } finally {
    first.destroy();
    second.destroy();
    a.destroy();
    b.destroy();
    server.destroy();
  }
});

function tableWriter() {
  const writer = createCollaborativeDocument({
    blocks: [
      parseBlock({
        content: {
          rows: [
            { cells: tableCells("a", "b") },
            { cells: tableCells("c", "d") },
          ],
          type: "tableContent",
        },
        id: "table",
        type: "table",
      }),
    ],
    definition: testDocument,
  });
  const editor = createCollaborativeEditor({
    document: writer,
    element: document.createElement("div"),
    extensions: [...tableExtensions()],
  });
  return { editor, writer };
}

test("acknowledging new empty cells preserves the active table selection", () => {
  const { editor, writer } = tableWriter();
  const server = createCollaborativeDocument({
    definition: testDocument,
    update: writer.snapshot(),
  });
  writer.subscribeLocal(server.applyUpdate);
  try {
    const grow = resizeTableAxis(editor.state, "table", "column", 3);
    if (!grow) throw new Error("Cannot grow table");
    applyTableEdit(editor, grow);
    const selected = tableAxisSelection(editor.state, "table", "column", 2);
    if (!selected) throw new Error("Cannot select column");
    editor.view.dispatch(editor.state.tr.setSelection(selected));
    server.anchorEmptyText();
    writer.applyUpdate(server.updateSince(writer.stateVector()));
    expect(editor.state.selection.eq(selected)).toBe(true);
    expect(editor.commands.undo()).toBe(true);
    expect(tableContext(editor.state, "table")?.map.width).toBe(2);
  } finally {
    editor.destroy();
    writer.destroy();
    server.destroy();
  }
});

test("one undo reverses a multi-step table drag and keeps the previous edit", () => {
  const { editor, writer } = tableWriter();
  try {
    const grow = resizeTableAxis(editor.state, "table", "column", 3);
    if (!grow) throw new Error("Cannot grow table");
    applyTableEdit(editor, grow);
    editor.view.dispatch(closeEditorHistory(editor.state.tr));
    const start = Date.now();
    for (const rows of [3, 4]) {
      const tr = resizeTableAxis(editor.state, "table", "row", rows);
      if (!tr) throw new Error("Cannot grow table");
      editor.view.dispatch(
        tr.setTime(start).setMeta(TABLE_EXTENSION_META, start),
      );
    }
    editor.view.dispatch(closeEditorHistory(editor.state.tr));
    expect(editor.commands.undo()).toBe(true);
    expect(tableContext(editor.state, "table")?.map).toMatchObject({
      height: 2,
      width: 3,
    });
    expect(editor.commands.redo()).toBe(true);
    expect(tableContext(editor.state, "table")?.map).toMatchObject({
      height: 4,
      width: 3,
    });
  } finally {
    editor.destroy();
    writer.destroy();
  }
});

test("undo restores a table after clearing the entire document", () => {
  const { editor, writer } = tableWriter();
  try {
    editor.view.dispatch(
      editor.state.tr.setSelection(new AllSelection(editor.state.doc)),
    );
    editor.view.dispatch(editor.state.tr.deleteSelection());
    expect(writer.blocks().map((b) => b.type)).toEqual(["paragraph"]);
    expect(editor.commands.undo()).toBe(true);
    expect(writer.blocks().map((b) => b.type)).toEqual(["table"]);
  } finally {
    editor.destroy();
    writer.destroy();
  }
});

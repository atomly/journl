// @vitest-environment jsdom

import { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import {
  addColumnAfter,
  addRowAfter,
  CellSelection,
  mergeCells,
  splitCell,
  TableMap,
} from "@tiptap/pm/tables";
import { expect, test } from "vitest";
import { decodeBlocks } from "../serialization/tiptap";
import { parseBlock, testDocument } from "../testing/contract";
import {
  testDocumentExtensions,
  testDocumentNode as toTiptapDocument,
} from "../testing/extensions";
import { tableCells } from "../testing/table";
import { openPrivateDocument } from "./editor";
import { blockAt, identityExtension } from "./identity";
import { keysExtension } from "./keys";

test("native table commands preserve BetterEditor identity, content, spans and resized widths", () => {
  let id = 0;
  const shared = openPrivateDocument(testDocument, [
    parseBlock({
      content: {
        columnWidths: [120, 140],
        headerRows: 1,
        rows: [
          { cells: tableCells("A", "B") },
          { cells: tableCells("C", "D") },
        ],
        type: "tableContent",
      },
      id: "table",
      type: "table",
    }),
  ]);
  const editor = new Editor({
    content: shared.content,
    element: document.createElement("div"),
    extensions: [
      ...testDocumentExtensions(),
      shared.collaboration,
      keysExtension(() => `new-${++id}`),
      identityExtension(() => `new-${++id}`),
    ],
  });
  const blocks = () => decodeBlocks(editor.state.doc);
  try {
    editor.view.dispatch(
      editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 5)),
    );
    expect(addRowAfter(editor.state, editor.view.dispatch)).toBe(true);
    expect(addColumnAfter(editor.state, editor.view.dispatch)).toBe(true);
    let table = editor.state.doc.firstChild?.firstChild;
    expect(table?.childCount).toBe(3);
    expect(table?.firstChild?.childCount).toBe(3);
    expect(blocks()[0]?.id).toBe("table");
    if (!table) throw new Error("Table missing");
    const map = TableMap.get(table);
    const start = blockAt(editor.state.doc, "table").pos + 2;
    const first = start + (map.map[0] ?? 0);
    const second = start + (map.map[1] ?? 0);
    editor.view.dispatch(
      editor.state.tr.setSelection(
        CellSelection.create(editor.state.doc, first, second),
      ),
    );
    expect(mergeCells(editor.state, editor.view.dispatch)).toBe(true);
    expect(JSON.stringify(blocks())).toContain('"colspan":2');
    expect(splitCell(editor.state, editor.view.dispatch)).toBe(true);
    table = editor.state.doc.firstChild?.firstChild;
    const cell = table?.firstChild?.firstChild;
    if (!cell) throw new Error("Cell missing");
    const resize = editor.state.tr;
    if (!table) throw new Error("Table missing after splitting");
    const currentMap = TableMap.get(table);
    const positions = new Set(
      Array.from(
        { length: currentMap.height },
        (_, row) => start + (currentMap.map[row * currentMap.width] ?? 0),
      ),
    );
    for (const pos of positions) {
      const current = resize.doc.nodeAt(pos);
      if (current)
        resize.setNodeMarkup(pos, undefined, {
          ...current.attrs,
          colwidth: [210],
        });
    }
    editor.view.dispatch(resize);
    const saved = blocks();
    expect(saved[0]).toMatchObject({
      content: { columnWidths: [210, undefined, 140], headerRows: 1 },
      id: "table",
    });
    expect(JSON.stringify(saved)).toContain('"text":"A"');
    expect(JSON.stringify(saved)).toContain('"text":"D"');
    expect(decodeBlocks(toTiptapDocument(saved))).toEqual(saved);
  } finally {
    editor.destroy();
  }
});

test("table widths follow logical columns across row spans", () => {
  const source = parseBlock({
    content: {
      columnWidths: [100, 240],
      rows: [
        {
          cells: [
            { content: "Spanning", props: { rowspan: 2 }, type: "tableCell" },
            { content: "Top right", type: "tableCell" },
          ],
        },
        { cells: [{ content: "Bottom right", type: "tableCell" }] },
      ],
      type: "tableContent",
    },
    id: "spans",
    type: "table",
  });
  const doc = toTiptapDocument([source]);
  expect(
    doc.firstChild?.firstChild?.lastChild?.firstChild?.attrs.colwidth,
  ).toEqual([240]);
  const saved = decodeBlocks(doc);
  expect(saved[0]).toMatchObject({
    content: { columnWidths: [100, 240] },
    id: "spans",
  });
  expect(decodeBlocks(toTiptapDocument(saved))).toEqual(saved);
});

test("Enter adds a line in a table cell and Tab at the end adds a row", () => {
  const editor = new Editor({
    content: toTiptapDocument([
      parseBlock({
        content: {
          rows: [{ cells: tableCells("A", "B") }],
          type: "tableContent",
        },
        id: "table",
        type: "table",
      }),
    ]).toJSON(),
    editorProps: { handleScrollToSelection: () => true },
    element: document.createElement("div"),
    extensions: [...testDocumentExtensions(), keysExtension(() => "new")],
  });
  try {
    let last = 0;
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === "tableParagraph") last = pos + node.nodeSize - 1;
    });
    editor.view.dispatch(
      editor.state.tr.setSelection(
        TextSelection.create(editor.state.doc, last),
      ),
    );
    editor.view.someProp("handleKeyDown", (handle) =>
      handle(editor.view, new KeyboardEvent("keydown", { key: "Enter" })),
    );
    editor.view.dispatch(editor.state.tr.insertText("Second line"));
    expect(editor.state.selection.$from.parent.textContent).toBe(
      "B\nSecond line",
    );
    const blocks = decodeBlocks(editor.state.doc);
    expect(decodeBlocks(toTiptapDocument(blocks))).toEqual(blocks);
    editor.view.someProp("handleKeyDown", (handle) =>
      handle(editor.view, new KeyboardEvent("keydown", { key: "Tab" })),
    );
    expect(editor.state.doc.firstChild?.firstChild?.childCount).toBe(2);
    expect(editor.state.selection.$from.parent.textContent).toBe("");
  } finally {
    editor.destroy();
  }
});

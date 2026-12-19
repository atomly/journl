// @vitest-environment jsdom
import type { AnyExtension } from "@tiptap/core";
import { expect, test, vi } from "vitest";
import { paragraph } from "../nodes/paragraph";
import { table as tableNode } from "../nodes/table";
import { AdapterReadError, fromTiptapDocument } from "../serialization/tiptap";
import { compose } from "../spec/compose";
import { custom, testDocument } from "../testing/contract";
import { testDocumentNode as toTiptapDocument } from "../testing/extensions";
import { tablePresentationExtensions } from "../ui/table-presentation";
import { createDocumentEditor } from "./editor";

const table = {
  content: { rows: [{ cells: ["One", "Two"] }], type: "tableContent" as const },
  id: "table",
  type: "table" as const,
};
const reference = {
  id: "reference",
  props: {
    blockId: "",
    documentId: "source",
    label: "Source",
    resolutionToken: "",
    targetKind: "document" as const,
    url: "https://example.com",
    version: 1 as const,
  },
  type: "bookmark" as const,
};
const create = (
  extensions: AnyExtension[],
  initialBlocks = [{ id: "a", type: "paragraph" as const }],
) =>
  createDocumentEditor({
    definition: compose(paragraph),
    element: document.createElement("div"),
    extensions,
    initialBlocks,
  });

test("plain editors do not install table or reference schemas", () => {
  const editor = create([]);
  try {
    expect(editor.schema.nodes.paragraph).toBeDefined();
    for (const name of [
      "table",
      "tableRow",
      "tableCell",
      "citation",
      "bookmark",
      "embedPreview",
    ])
      expect(editor.schema.nodes[name]).toBeUndefined();
  } finally {
    editor.destroy();
  }
});

test("table and reference features can be installed independently", () => {
  const tables = createDocumentEditor({
    definition: compose(paragraph, tableNode),
    element: document.createElement("div"),
    extensions: [],
    initialBlocks: [table],
  });
  const references = createDocumentEditor({
    definition: compose(paragraph, ...custom),
    element: document.createElement("div"),
    extensions: [],
    initialBlocks: [reference],
  });
  try {
    expect(tables.schema.nodes.citation).toBeUndefined();
    expect(references.schema.nodes.table).toBeUndefined();
    expect(fromTiptapDocument(tables.state.doc)).toEqual(
      fromTiptapDocument(toTiptapDocument([table])),
    );
    expect(fromTiptapDocument(references.state.doc)[0]).toMatchObject(
      reference,
    );
  } finally {
    tables.destroy();
    references.destroy();
  }
});

test("omitting a feature fails with preserved content instead of silently removing its nodes", () => {
  for (const block of [table, reference]) {
    let failure: unknown;
    try {
      createDocumentEditor({
        definition: compose(paragraph),
        element: document.createElement("div"),
        extensions: [],
        // @ts-expect-error Simulate an unsupported block from an older writer.
        initialBlocks: [block],
      });
    } catch (error) {
      failure = error;
    }
    expect(failure).toBeInstanceOf(AdapterReadError);
    if (!(failure instanceof AdapterReadError)) throw failure;
    expect(failure.original).toEqual([block]);
  }
});

test("consumer presentation replaces an optional feature schema exactly once", () => {
  const editor = createDocumentEditor({
    definition: compose(paragraph, tableNode),
    element: document.createElement("div"),
    extensions: tablePresentationExtensions(),
    initialBlocks: [table],
  });
  try {
    expect(
      editor.extensionManager.extensions.filter(
        (extension) => extension.name === "table",
      ),
    ).toHaveLength(1);
    expect(
      editor.view.dom.querySelectorAll(".better-editor-table-wrapper"),
    ).toHaveLength(1);
    expect(fromTiptapDocument(editor.state.doc)).toEqual(
      fromTiptapDocument(toTiptapDocument([table])),
    );
  } finally {
    editor.destroy();
  }
});

test("editability notifications do not normalize unchanged content into a save", () => {
  const onCommit = vi.fn();
  const editor = createDocumentEditor({
    definition: testDocument,
    element: document.createElement("div"),
    extensions: [],
    initialBlocks: [{ content: "Existing", id: "a", type: "paragraph" }],
    onCommit,
  });
  try {
    editor.setEditable(false);
    editor.setEditable(true);
    expect(onCommit).not.toHaveBeenCalled();
    editor.commands.insertContent("New ");
    expect(onCommit).toHaveBeenCalledTimes(1);
  } finally {
    editor.destroy();
  }
});

test("presentation cannot silently add an unselected table", () => {
  expect(() => create(tablePresentationExtensions())).toThrow(
    "outside the document definition",
  );
});

// @vitest-environment jsdom

import { editingExtension } from "@acme/better-editor/engine/commands";
import { compileExtensions } from "@acme/better-editor/engine/compile";
import { createEditor } from "@acme/better-editor/engine/editor";
import { identityExtension } from "@acme/better-editor/engine/identity";
import { keysExtension } from "@acme/better-editor/engine/keys";
import {
  fromTiptapDocument,
  toTiptapDocument,
} from "@acme/better-editor/serialization/tiptap";
import { journlDocument } from "@acme/document/definition";
import { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { expect, test, vi } from "vitest";
import type { ReferenceResolver } from "./reference-insertion";
import { insertTiptapReference } from "./reference-insertion";
import { referencePaste } from "./reference-paste";

const url = "https://example.invalid/source";
type Result = Awaited<ReturnType<ReferenceResolver>>;
const resolved: Result = {
  items: [
    {
      preview: { status: "ready" },
      target: { blockId: "block", documentId: "target", kind: "document" },
    },
  ],
};
function setup(text = "") {
  return new Editor({
    content: toTiptapDocument(journlDocument, [
      { content: text, id: "source", type: "paragraph" },
    ]).toJSON(),
    element: document.createElement("div"),
    extensions: [
      ...compileExtensions(journlDocument),
      editingExtension(() => crypto.randomUUID()),
      keysExtension(() => crypto.randomUUID()),
      identityExtension(() => crypto.randomUUID()),
    ],
  });
}

test("a pending URL follows its token while human typing moves the caret", async () => {
  const editor = setup();
  let finish: ((result: Result) => void) | undefined;
  try {
    insertTiptapReference(
      editor.view,
      url,
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    editor.view.dispatch(editor.state.tr.insertText("Keep typing"));
    finish?.({
      items: [
        {
          preview: { href: "/pages/target#block=block", status: "ready" },
          target: { blockId: "block", documentId: "target", kind: "document" },
        },
      ],
    });
    await vi.waitFor(() =>
      expect(
        fromTiptapDocument(journlDocument, editor.state.doc)[0],
      ).toMatchObject({
        id: "source",
        props: { blockId: "block", documentId: "target", resolutionToken: "" },
        type: "referenceCard",
      }),
    );
    expect(editor.state.doc.textContent).toContain("Keep typing");
  } finally {
    editor.destroy();
  }
});

test("deleting a pending reference prevents a late resolver from resurrecting it", async () => {
  const editor = setup();
  let finish: ((result: Result) => void) | undefined;
  try {
    insertTiptapReference(
      editor.view,
      url,
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const wrapper = editor.state.doc.firstChild;
    if (!wrapper) throw new Error("Missing card");
    editor.view.dispatch(editor.state.tr.delete(0, wrapper.nodeSize));
    const original = editor.state.doc.toJSON();
    finish?.({ items: [] });
    await Promise.resolve();
    expect(editor.state.doc.toJSON()).toEqual(original);
  } finally {
    editor.destroy();
  }
});

test("resolver failure restores an authored link alias and styles", async () => {
  const editor = setup("Alias");
  try {
    const mark = editor.schema.marks.bold;
    if (!mark) throw new Error("Missing mark");
    const transaction = editor.state.tr.addMark(2, 7, mark.create());
    editor.view.dispatch(
      transaction.setSelection(TextSelection.create(transaction.doc, 2, 7)),
    );
    const before = fromTiptapDocument(journlDocument, editor.state.doc);
    insertTiptapReference(
      editor.view,
      url,
      async () => {
        throw new Error("offline");
      },
      "Alias",
    );
    await vi.waitFor(() => expect(editor.state.doc.textContent).toBe("Alias"));
    expect(fromTiptapDocument(journlDocument, editor.state.doc)).toEqual(
      before,
    );
  } finally {
    editor.destroy();
  }
});

test.each(["success", "interruption"])(
  "link conversion keeps the card and subsequent typing after resolver %s",
  async (outcome) => {
    const editor = setup("Alias");
    try {
      editor.view.dispatch(
        editor.state.tr.setSelection(
          TextSelection.create(editor.state.doc, 2, 7),
        ),
      );
      expect(
        insertTiptapReference(
          editor.view,
          url,
          async () => {
            if (outcome === "interruption") throw new Error("Load failed");
            return { items: [] };
          },
          "Alias",
          "referenceCard",
        ),
      ).toBe(true);
      expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");
      editor.view.dispatch(editor.state.tr.insertText("After card"));
      await vi.waitFor(() =>
        expect(
          fromTiptapDocument(journlDocument, editor.state.doc)[0],
        ).toMatchObject({
          props: { label: "Alias", resolutionToken: "", url },
          type: "referenceCard",
        }),
      );
      expect(
        fromTiptapDocument(journlDocument, editor.state.doc).at(-1),
      ).toMatchObject({
        content: [{ text: "After card" }],
        type: "paragraph",
      });
      editor.state.doc.check();
      expect(editor.isEditable).toBe(true);
    } finally {
      editor.destroy();
    }
  },
);

test("Journl handles a plain URL before generic rich copy", () => {
  const resolveUrl = vi.fn(async () => ({ items: [] }));
  const editor = createEditor({
    definition: journlDocument,
    element: document.createElement("div"),
    extensions: [referencePaste(() => ({ resolveUrl }))],
    initialBlocks: [{ id: "a", type: "paragraph" }],
  });
  try {
    const paste = Object.assign(
      new Event("paste", { bubbles: true, cancelable: true }),
      {
        clipboardData: {
          files: [],
          getData: (kind: string) => (kind === "text/plain" ? url : ""),
        },
      },
    );
    editor.view.dom.dispatchEvent(paste);
    expect(resolveUrl).toHaveBeenCalledOnce();
    expect(editor.state.doc.firstChild?.firstChild?.type.name).toBe(
      "referenceCard",
    );
  } finally {
    editor.destroy();
  }
});
test("a late result waits while the editor is read-only", async () => {
  const editor = setup();
  try {
    let finish: ((r: Result) => void) | undefined;
    const promise = new Promise<Result>((resolve) => {
      finish = resolve;
    });
    insertTiptapReference(editor.view, url, () => promise);
    editor.setEditable(false);
    const before = editor.state.doc.toJSON();
    finish?.({ items: [] });
    await promise;
    expect(editor.state.doc.toJSON()).toEqual(before);
  } finally {
    editor.destroy();
  }
});

test("a duplicated block does not take over the original's lookup", async () => {
  let finish: ((result: Result) => void) | undefined;
  const delayed = new Promise<Result>((resolve) => {
    finish = resolve;
  });
  const editor = createEditor({
    definition: journlDocument,
    element: document.createElement("div"),
    extensions: [referencePaste(() => ({ resolveUrl: () => delayed }))],
    initialBlocks: [{ content: "ab", id: "p", type: "paragraph" }],
  });
  const tokens = () => {
    const found: unknown[] = [];
    editor.state.doc.descendants((node) => {
      if (node.type.name === "contentReference")
        found.push(node.attrs.props.resolutionToken);
    });
    return found;
  };
  try {
    editor.commands.setTextSelection(3);
    insertTiptapReference(
      editor.view,
      url,
      () => delayed,
      "Alias",
      "contentReference",
    );
    editor.commands.keyboardShortcut("Mod-d");
    const [original, copy] = tokens();
    expect(original).not.toBe("");
    expect(copy).toBe("");
    // Remove the original. The copy keeps its URL and stays unresolved.
    const first = editor.state.doc.firstChild;
    if (!first) throw new Error("Missing original");
    editor.view.dispatch(editor.state.tr.delete(0, first.nodeSize));
    const before = editor.state.doc.toJSON();
    finish?.(resolved);
    await delayed;
    await Promise.resolve();
    expect(editor.state.doc.toJSON()).toEqual(before);
  } finally {
    editor.destroy();
  }
});

test("a pending inline reference replaces marked text without inheriting its marks", async () => {
  const save = vi.fn();
  const editor = createEditor({
    definition: journlDocument,
    element: document.createElement("div"),
    extensions: [],
    initialBlocks: [
      {
        content: [{ styles: { bold: true }, text: "Alias", type: "text" }],
        id: "p",
        type: "paragraph",
      },
    ],
    onCommit: save,
  });
  let fail: ((error: Error) => void) | undefined;
  const delayed = new Promise<Result>((_, reject) => {
    fail = reject;
  });
  try {
    editor.commands.setTextSelection({ from: 2, to: 7 });
    expect(
      insertTiptapReference(
        editor.view,
        url,
        () => delayed,
        "Alias",
        "contentReference",
      ),
    ).toBe(true);
    expect(editor.isEditable).toBe(true);
    expect(save.mock.calls[0]?.[0]).toMatchObject([
      { content: [{ props: { label: "Alias" }, type: "contentReference" }] },
    ]);
    fail?.(new Error("Lookup failed"));
    await vi.waitFor(() => expect(editor.state.doc.textContent).toBe("Alias"));
    expect(editor.state.doc.nodeAt(2)?.marks[0]?.type.name).toBe("bold");
  } finally {
    editor.destroy();
  }
});

test("a lookup cannot follow a copy into the same paragraph after the original is deleted", async () => {
  let finish: ((result: Result) => void) | undefined;
  const delayed = new Promise<Result>((resolve) => {
    finish = resolve;
  });
  const editor = createEditor({
    definition: journlDocument,
    element: document.createElement("div"),
    extensions: [referencePaste(() => ({ resolveUrl: () => delayed }))],
    initialBlocks: [{ content: "ab", id: "p", type: "paragraph" }],
  });
  try {
    editor.commands.setTextSelection(3);
    expect(
      insertTiptapReference(
        editor.view,
        url,
        () => delayed,
        "Alias",
        "contentReference",
      ),
    ).toBe(true);
    const { dom } = editor.view.serializeForClipboard(
      editor.state.doc.slice(3, 4),
    );
    editor.commands.setTextSelection(5);
    editor.view.pasteHTML(
      dom.innerHTML,
      Object.assign(new Event("paste"), { clipboardData: null }),
    );
    editor.view.dispatch(editor.state.tr.delete(3, 4));
    const copy = editor.state.doc.nodeAt(4);
    expect(copy?.type.name).toBe("contentReference");
    finish?.({
      items: [
        {
          preview: { status: "ready" },
          target: { documentId: "resolved", kind: "document" },
        },
      ],
    });
    await delayed;
    expect(editor.state.doc.nodeAt(4)?.attrs.props).toMatchObject({
      documentId: "",
      label: "Alias",
      resolutionToken: "",
    });
  } finally {
    editor.destroy();
  }
});

test("rich copies preserve the named inline atom and its complete target", () => {
  const editor = createEditor({
    definition: journlDocument,
    element: document.createElement("div"),
    extensions: [
      referencePaste(() => ({ resolveUrl: async () => ({ items: [] }) })),
    ],
    initialBlocks: [{ content: "ab", id: "p", type: "paragraph" }],
  });
  try {
    const props = {
      blockId: "original",
      documentId: "target",
      label: "Alias",
      resolutionToken: "",
      targetKind: "document",
      url,
      version: 1,
    };
    const span = document.createElement("span");
    span.setAttribute("data-better-editor-inline", "contentReference");
    span.setAttribute("data-better-editor-attrs", JSON.stringify({ props }));
    span.textContent = "Alias";
    editor.commands.setTextSelection(3);
    editor.view.pasteHTML(
      span.outerHTML,
      Object.assign(new Event("paste"), { clipboardData: null }),
    );
    expect(editor.state.doc.nodeAt(3)?.attrs.props).toEqual(props);
    const { dom } = editor.view.serializeForClipboard(
      editor.state.doc.slice(3, 4),
    );
    const copy = dom.querySelector(
      'span[data-better-editor-inline="contentReference"]',
    );
    expect(copy?.getAttribute("data-better-editor-attrs")).toBe(
      JSON.stringify({ props }),
    );
  } finally {
    editor.destroy();
  }
});

test.each([true, false])(
  "only a final drop copy detaches the pending lookup (copy at drop %s)",
  async (copy) => {
    let finish: ((result: Result) => void) | undefined;
    const delayed = new Promise<Result>((resolve) => {
      finish = resolve;
    });
    const editor = createEditor({
      definition: journlDocument,
      element: document.createElement("div"),
      extensions: [referencePaste(() => ({ resolveUrl: () => delayed }))],
      initialBlocks: [{ content: "ab", id: "p", type: "paragraph" }],
    });
    try {
      editor.commands.setTextSelection(3);
      insertTiptapReference(
        editor.view,
        url,
        () => delayed,
        "Alias",
        "contentReference",
      );
      editor.commands.setNodeSelection(3);
      const { view } = editor;
      // The user changes the modifier after dragstart. ProseMirror recomputes
      // whether to move from the final Ctrl (Option on macOS) key state.
      view.dragging = { move: copy, slice: view.state.selection.content() };
      vi.spyOn(view, "posAtCoords").mockReturnValue({ inside: 2, pos: 5 });
      view.dom.dispatchEvent(
        Object.assign(
          new MouseEvent("drop", {
            altKey: copy,
            bubbles: true,
            cancelable: true,
            ctrlKey: copy,
          }),
          { dataTransfer: { files: [], getData: () => "", types: [] } },
        ),
      );
      if (copy) {
        expect(view.state.doc.nodeAt(5)?.type.name).toBe("contentReference");
        view.dispatch(view.state.tr.delete(3, 4));
      }
      finish?.({
        items: [
          {
            preview: { status: "ready" },
            target: { documentId: "resolved", kind: "document" },
          },
        ],
      });
      await delayed;
      expect(view.state.doc.nodeAt(4)?.attrs.props).toMatchObject({
        documentId: copy ? "" : "resolved",
        resolutionToken: "",
      });
    } finally {
      editor.destroy();
    }
  },
);

test("a lookup that finishes while the editor is read-only settles once editing resumes", async () => {
  const editor = setup("ab");
  let finish: ((result: Result) => void) | undefined;
  const delayed = new Promise<Result>((resolve) => {
    finish = resolve;
  });
  try {
    editor.commands.setTextSelection(3);
    insertTiptapReference(
      editor.view,
      url,
      () => delayed,
      "Alias",
      "contentReference",
    );
    // The editor is locked while the assistant writes.
    editor.setEditable(false);
    finish?.(resolved);
    await delayed;
    await Promise.resolve();
    expect(editor.state.doc.nodeAt(3)?.attrs.props.resolutionToken).not.toBe(
      "",
    );
    editor.setEditable(true);
    await vi.waitFor(() =>
      expect(editor.state.doc.nodeAt(3)?.attrs.props).toMatchObject({
        documentId: "target",
        resolutionToken: "",
      }),
    );
  } finally {
    editor.destroy();
  }
});

test("a lookup follows its reference into the new block after Enter", async () => {
  const editor = setup("ab");
  let finish: ((result: Result) => void) | undefined;
  const delayed = new Promise<Result>((resolve) => {
    finish = resolve;
  });
  try {
    editor.commands.setTextSelection(3);
    insertTiptapReference(
      editor.view,
      url,
      () => delayed,
      "Alias",
      "contentReference",
    );
    // Split before the reference, so it moves to a block with a new ID.
    editor.commands.setTextSelection(3);
    editor.commands.enter();
    finish?.(resolved);
    await delayed;
    await vi.waitFor(() => {
      const [, moved] = fromTiptapDocument(journlDocument, editor.state.doc);
      expect(moved?.id).not.toBe("source");
      expect(JSON.stringify(moved)).toContain('"documentId":"target"');
      expect(JSON.stringify(editor.state.doc.toJSON())).not.toMatch(
        /"resolutionToken":"[^"]/,
      );
    });
  } finally {
    editor.destroy();
  }
});

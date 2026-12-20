// @vitest-environment jsdom

import { createCollaborativeDocument } from "@acme/better-editor/engine/collaboration";
import { createDocumentEditor } from "@acme/better-editor/engine/editor";
import { TextSelection } from "@tiptap/pm/state";
import { expect, test, vi } from "vitest";
import { handbook } from "../testing/handbook";

test("invalid rich paste cannot publish to a shared document or replace the selection", () => {
  const shared = createCollaborativeDocument({
    blocks: [{ content: "Keep this", id: "p", type: "paragraph" }],
    definition: handbook,
  });
  const editor = createDocumentEditor({
    definition: handbook,
    element: document.createElement("div"),
    extensions: [shared.extension],
    initialBlocks: [],
  });
  try {
    const { view } = editor;
    const { doc } = view.state;
    const selection = TextSelection.create(doc, 2, 6);
    view.dispatch(view.state.tr.setSelection(selection));
    const original = shared.blocks();
    const emitted = vi.fn();
    shared.subscribeLocal(emitted);
    const { dom } = view.serializeForClipboard(doc.slice(0, doc.content.size));
    const body = dom.querySelector("[data-better-editor-attrs]");
    if (!body) throw new Error("Expected rich block attributes");
    body.setAttribute(
      "data-better-editor-attrs",
      JSON.stringify({ props: { future: "bad" } }),
    );
    view.pasteHTML(
      dom.innerHTML,
      Object.assign(new Event("paste"), { clipboardData: null }),
    );
    expect(emitted).not.toHaveBeenCalled();
    expect(view.state.doc).toBe(doc);
    expect(view.state.selection.eq(selection)).toBe(true);
    expect(shared.blocks()).toEqual(original);
    expect(editor.isEditable).toBe(true);

    // A valid open slice still replaces the selected text in place.
    view.pasteHTML(
      "<p><strong>this</strong></p>",
      Object.assign(new Event("paste"), { clipboardData: null }),
    );
    expect(emitted).toHaveBeenCalledTimes(1);
    expect(view.state.doc.textContent).toBe("this this");
    expect(shared.blocks()).toMatchObject([
      {
        content: [{ styles: { bold: true }, text: "this" }, { text: " this" }],
        id: "p",
      },
    ]);
  } finally {
    editor.destroy();
    shared.destroy();
  }
});

test("a drop cannot introduce an invalid inline atom into the draft", () => {
  const onCommit = vi.fn();
  const editor = createDocumentEditor({
    definition: handbook,
    element: document.createElement("div"),
    extensions: [],
    initialBlocks: [{ id: "p", type: "paragraph" }],
    onCommit,
  });
  try {
    const { view } = editor;
    const { doc, schema, tr } = view.state;
    const mention = schema.node("mention", {
      props: { label: "missing user" },
    });
    view.dispatch(tr.insert(2, mention).setMeta("uiEvent", "drop"));
    expect(view.state.doc).toBe(doc);
    expect(editor.isEditable).toBe(true);
    expect(onCommit).not.toHaveBeenCalled();
  } finally {
    editor.destroy();
  }
});

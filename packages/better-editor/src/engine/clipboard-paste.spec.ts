// @vitest-environment jsdom

import { openReplica } from "@acme/better-editor/engine/collaboration";
import { createEditor } from "@acme/better-editor/engine/editor";
import { TextSelection } from "@tiptap/pm/state";
import { expect, test, vi } from "vitest";
import { parseBlock, testDocument } from "../testing/contract";
import { handbook } from "../testing/handbook";
import { mountEditor } from "./mount-editor";

test("invalid rich paste cannot publish to a shared document or replace the selection", () => {
  const shared = openReplica({
    blocks: [{ content: "Keep this", id: "p", type: "paragraph" }],
    definition: handbook,
  });
  const editor = mountEditor({
    collaboration: shared.extension,
    definition: shared.definition,
    element: document.createElement("div"),
    extensions: [],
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
  const editor = createEditor({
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

const source = "if (ready) {\n  start();\n}";
test.each([
  { expected: source, from: 0, name: "all of its text", to: source.length },
  { expected: "  start();\n", from: 13, name: "a part of it", to: 24 },
  { expected: "start", from: 15, name: "a word", to: 20 },
])(
  "code in code is exactly what was copied: $name",
  ({ expected, from, to }) => {
    const editor = createEditor({
      definition: testDocument,
      element: document.createElement("div"),
      extensions: [],
      initialBlocks: [
        parseBlock({ content: source, id: "from", type: "codeBlock" }),
        parseBlock({ content: "<>", id: "to", type: "codeBlock" }),
      ],
    });
    const { view } = editor;
    const data = new Map<string, string>();
    const fire = (type: "copy" | "paste", start: number, end = start) => {
      editor.commands.setTextSelection({ from: start, to: end });
      const event = new Event(type, { bubbles: true, cancelable: true });
      const clipboardData = {
        clearData: () => data.clear(),
        files: [],
        getData: (key: string) => data.get(key) ?? "",
        setData: (key: string, value: string) => data.set(key, value),
      };
      view.dom.dispatchEvent(Object.assign(event, { clipboardData }));
      expect(event.defaultPrevented).toBe(true);
    };
    try {
      fire("copy", 2 + from, 2 + to);
      const target = view.state.doc.child(0).nodeSize + 3;
      fire("paste", target);
      expect(view.state.doc.lastChild?.textContent).toBe(`<${expected}>`);
      editor.commands.undo();

      // Plain text from another app stays as it is, also with a fence.
      data.delete("text/html");
      data.set("text/plain", "```\ncode\n```");
      fire("paste", target);
      expect(view.state.doc.lastChild?.textContent).toBe("<```\ncode\n```>");
    } finally {
      editor.destroy();
    }
  },
);

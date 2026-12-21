// @vitest-environment jsdom

import { expect, test, vi } from "vitest";
import { testDocument } from "../testing/contract";
import { createDocumentEditor } from "./editor";
import { executeSlashItem, setSlashItems } from "./slash-items";
import { slashKey } from "./suggestions";

test("a retained slash activation cannot invoke consumer code after destruction", () => {
  const element = document.createElement("div");
  document.body.append(element);
  const editor = createDocumentEditor({
    definition: testDocument,
    element,
    extensions: [],
    initialBlocks: [{ id: "p", type: "paragraph" }],
  });
  const run = vi.fn(({ transaction }) => transaction.insertText("Changed"));
  try {
    setSlashItems(editor, {
      enabled: true,
      items: [{ id: "run", run, title: "Run" }],
    });
    editor.view.focus();
    editor.commands.insertContent("/r");
    expect(slashKey.getState(editor.state)?.items[0]?.id).toBe("run");
    editor.destroy();
    expect(executeSlashItem(editor, "run")).toBe(false);
    expect(run).not.toHaveBeenCalled();
  } finally {
    editor.destroy();
    element.remove();
  }
});

test("without a slash menu Enter preserves the typed command as text", () => {
  const element = document.createElement("div");
  document.body.append(element);
  const editor = createDocumentEditor({
    definition: testDocument,
    element,
    extensions: [],
    initialBlocks: [{ id: "p", type: "paragraph" }],
  });
  try {
    editor.view.focus();
    editor.commands.insertContent("/heading");
    editor.view.dom.dispatchEvent(
      new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key: "Enter",
      }),
    );
    expect(editor.state.doc.textContent).toBe("/heading");
  } finally {
    editor.destroy();
    element.remove();
  }
});

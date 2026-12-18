// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import { expect, test } from "vitest";
import { testDocumentExtensions } from "../testing/extensions";
import { restoreEditorFocus, shortcutKeys } from "./controls";

test("shortcuts read as each platform writes them", () => {
  expect(shortcutKeys("Mod-Shift-z", true)).toEqual({
    aria: "Meta+Shift+Z",
    labels: ["⌘", "⇧", "Z"],
  });
  expect(shortcutKeys("Mod-Shift-z", false)).toEqual({
    aria: "Control+Shift+Z",
    labels: ["Ctrl", "Shift", "Z"],
  });
  expect(shortcutKeys("Mod-Shift-ArrowUp", false).labels).toEqual([
    "Ctrl",
    "Shift",
    "↑",
  ]);
  expect(shortcutKeys("Tab", false)).toEqual({ aria: "Tab", labels: ["Tab"] });
  expect(shortcutKeys("Mod-]", true).labels).toEqual(["⌘", "]"]);
});

test("a closing popup returns focus to the editor, unless the user already moved it elsewhere", () => {
  const host = document.createElement("div");
  document.body.append(host);
  const editor = new Editor({
    element: host,
    extensions: testDocumentExtensions(),
  });
  const popup = document.createElement("div");
  popup.setAttribute("role", "menu");
  const item = document.createElement("button");
  popup.append(item);
  document.body.append(popup);
  try {
    // Another menu opened while this one was closing: it keeps focus.
    popup.setAttribute("data-open", "");
    item.focus();
    expect(restoreEditorFocus(editor)).toBe(false);
    expect(document.activeElement).toBe(item);

    // Focus left behind in a closing menu returns to the editor.
    popup.removeAttribute("data-open");
    popup.setAttribute("data-closed", "");
    restoreEditorFocus(editor);
    expect(editor.view.dom.contains(document.activeElement)).toBe(true);

    // A control the user just clicked, such as the trigger of a menu that is
    // still opening, keeps focus too.
    const trigger = document.createElement("button");
    document.body.append(trigger);
    trigger.focus();
    restoreEditorFocus(editor);
    expect(document.activeElement).toBe(trigger);
    trigger.remove();

    // So does a control inside a node view, which sits within the editor.
    const nodeControl = document.createElement("button");
    editor.view.dom.append(nodeControl);
    nodeControl.focus();
    restoreEditorFocus(editor);
    expect(document.activeElement).toBe(nodeControl);
    nodeControl.remove();

    // So does focus that was already lost.
    item.focus();
    item.blur();
    restoreEditorFocus(editor);
    expect(editor.view.dom.contains(document.activeElement)).toBe(true);
  } finally {
    editor.destroy();
    host.remove();
    popup.remove();
  }
});

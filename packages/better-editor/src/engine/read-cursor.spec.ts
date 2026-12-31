// @vitest-environment jsdom

import { TextSelection } from "@tiptap/pm/state";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { parseBlock, testDocument } from "../testing/contract";
import { createEditor } from "./editor";

/** A busy browser reports a new cursor later than the editor waits for it. */
const holdReport = (event: Event) => event.stopImmediatePropagation();

beforeEach(() => {
  vi.useFakeTimers();
  // jsdom has no layout. ProseMirror asks what is under every press.
  document.elementFromPoint = () => null;
  window.addEventListener("selectionchange", holdReport, true);
});

afterEach(() => {
  vi.useRealTimers();
  window.removeEventListener("selectionchange", holdReport, true);
  document.body.replaceChildren();
});

/** A note with its cursor after "Fir", and the focus just back from a form. */
async function noteWithNewFocus() {
  const element = document.body.appendChild(document.createElement("div"));
  const { view } = createEditor({
    definition: testDocument,
    element,
    extensions: [],
    initialBlocks: [
      parseBlock({ content: "First", id: "first", type: "paragraph" }),
      parseBlock({ content: "Second", id: "second", type: "paragraph" }),
    ],
    onCommit: vi.fn(),
  });
  const [first, second] = view.dom.querySelectorAll("p");
  if (!first || !second) throw new Error("The note has no lines");
  const old = view.posAtDOM(first, 0) + 3;
  view.dispatch(
    view.state.tr.setSelection(TextSelection.create(view.state.doc, old)),
  );
  await vi.advanceTimersByTimeAsync(100);
  view.focus();
  // In a browser, the next press is an event of its own.
  await vi.advanceTimersByTimeAsync(0);
  return { first, second, view };
}

/** Where the cursor of the browser is. */
const cursor = () => {
  const selection = document.getSelection();
  return [selection?.anchorNode?.textContent, selection?.anchorOffset];
};

test("a click right after the focus keeps its place", async () => {
  const { second, view } = await noteWithNewFocus();
  second.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  document.getSelection()?.collapse(second.firstChild, 2);
  vi.advanceTimersByTime(20);
  expect(cursor()).toEqual(["Second", 2]);
  expect(view.state.selection.$head.parent.textContent).toBe("Second");
});

test("a key right after the focus keeps its place", async () => {
  const { first, view } = await noteWithNewFocus();
  view.dom.dispatchEvent(
    new KeyboardEvent("keydown", { bubbles: true, key: "End" }),
  );
  document.getSelection()?.collapse(first.firstChild, 5);
  vi.advanceTimersByTime(20);
  expect(cursor()).toEqual(["First", 5]);
  expect(view.state.selection.$head.parentOffset).toBe(5);
});

test("a focus without a press brings back the old cursor", async () => {
  const { first } = await noteWithNewFocus();
  document.getSelection()?.collapse(first.firstChild, 0);
  vi.advanceTimersByTime(20);
  expect(cursor()).toEqual(["First", 3]);
});

// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { blockEntries } from "../engine/block-entries";
import { selectedBlock } from "../engine/commands";
import { createEditor } from "../engine/editor";
import { blockAt } from "../engine/identity";
import { applySlashChoice } from "../engine/suggestions";
import { toggleCollapsed } from "../engine/toggle";
import { type DocumentBlock, testDocument } from "../testing/contract";
import { blockPresentationExtensions } from "./block-presentation";
import { TableOfContents } from "./table-of-contents";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const heading = (
  id: string,
  level: 2 | 3,
  children?: DocumentBlock[],
): DocumentBlock => ({
  content: id,
  id,
  props: { isToggleable: Boolean(children), level },
  type: "heading",
  ...(children ? { children } : {}),
});

function setup(initialBlocks: DocumentBlock[]) {
  const editor = createEditor({
    definition: testDocument,
    element: document.createElement("div"),
    extensions: blockPresentationExtensions(),
    initialBlocks,
  });
  editor.view.setProps({ handleScrollToSelection: () => true });
  return editor;
}

test("the list follows the headings and opens the toggles around one", async () => {
  const scroll = vi.fn();
  Element.prototype.scrollIntoView = scroll;
  const editor = setup([
    heading("Rooms", 2, [heading("Kitchen", 3)]),
    { content: "Text", id: "text", type: "paragraph" },
  ]);
  const host = document.createElement("div");
  const root = createRoot(host);
  const rows = () =>
    [...host.querySelectorAll("button")].map((row) => [
      row.textContent,
      row.style.paddingInlineStart,
    ]);
  try {
    await act(async () => root.render(<TableOfContents editor={editor} />));
    expect(rows()).toEqual([
      ["Rooms", "0px"],
      ["Kitchen", "14px"],
    ]);
    await act(async () => {
      const { pos } = blockAt(editor.state.doc, "Kitchen");
      editor.view.dispatch(editor.state.tr.insertText("Small ", pos + 2));
    });
    expect(rows()[1]?.[0]).toBe("Small Kitchen");

    const close = toggleCollapsed(editor.state, "Rooms");
    if (close) editor.view.dispatch(close);
    const collapsed = () =>
      editor.view.dom.querySelector('[data-collapsed="true"]');
    expect(collapsed()).not.toBeNull();
    await act(async () => host.querySelectorAll("button")[1]?.click());
    expect(collapsed()).toBeNull();
    expect(selectedBlock(editor.state)?.id).toBe("Kitchen");
    expect(scroll).toHaveBeenCalledOnce();

    await act(async () => {
      editor.commands.clearContent();
    });
    expect(host.textContent).toBe("Headings appear here.");
  } finally {
    await act(async () => root.unmount());
    editor.destroy();
  }
});

test("choosing it from the / menu leaves a line to write on below", () => {
  const editor = setup([{ content: "/", id: "a", type: "paragraph" }]);
  const choice = blockEntries(testDocument).find(
    ({ type }) => type === "tableOfContents",
  );
  editor.commands.setTextSelection(3);
  const tr = choice && applySlashChoice(editor.state, choice, () => "below");
  if (tr) editor.view.dispatch(tr);
  expect(
    editor.state.doc.children.map((block) => block.firstChild?.type.name),
  ).toEqual(["tableOfContents", "paragraph"]);
  expect(selectedBlock(editor.state)?.id).toBe("below");
  editor.destroy();
});

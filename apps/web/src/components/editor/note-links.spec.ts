// @vitest-environment jsdom
import { createDocumentEditor } from "@acme/better-editor/engine/editor";
import type { DocumentBlock } from "@acme/document";
import { journlDocument } from "@acme/document/definition";
import type { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { expect, onTestFinished, test, vi } from "vitest";
import {
  canOpenNoteLinks,
  closeNoteLinks,
  createNoteLinks,
  insertNoteLink,
  noteLinkQuery,
  openNoteLinks,
} from "./note-links";

const note = {
  documentId: "2b6fae0e-5a55-4d3c-9b8f-6f2f3a4b5c6d",
  href: "https://journl.example/w/sam/pages/1",
};

// jsdom has no layout to scroll the caret into.
Range.prototype.getBoundingClientRect ??= () => new DOMRect();
Range.prototype.getClientRects ??= () => document.body.getClientRects();

function write(
  text: string,
  block: Pick<DocumentBlock, "type"> = { type: "paragraph" },
) {
  const { extension, keys } = createNoteLinks();
  const element = document.createElement("div");
  document.body.append(element);
  const editor = createDocumentEditor({
    definition: journlDocument,
    element,
    extensions: [extension],
    initialBlocks: [{ content: text, id: "p", ...block } as DocumentBlock],
  });
  onTestFinished(() => {
    editor.destroy();
    element.remove();
  });
  caret(editor, text.length);
  return { editor, keys };
}

/** Put the caret, or a selection, in the only block. Offsets count its text. */
function caret(editor: Editor, from: number, to = from) {
  const start = 2;
  editor.view.dispatch(
    editor.state.tr.setSelection(
      TextSelection.create(editor.state.doc, start + from, start + to),
    ),
  );
}
function type(editor: Editor, text: string) {
  for (const letter of text)
    editor.view.dispatch(editor.state.tr.insertText(letter));
}
const typed = (editor: Editor) => noteLinkQuery(editor)?.text;

test.each([
  ["", "@", ""],
  ["See ", "@balcony gar", "balcony gar"],
  ["See (", "@b", "b"],
  ["me", "@example.com", undefined],
  ["Meet ", "@ noon", undefined],
  ["See ", `@${"long ".repeat(13)}`, undefined],
])("after %o, typing %o searches for %o", (before, text, query) => {
  const { editor } = write(before);
  type(editor, text);
  expect(typed(editor)).toBe(query);
});

test("code keeps a plain @", () => {
  const { editor } = write("", { type: "codeBlock" });
  type(editor, "@b");
  expect(typed(editor)).toBeUndefined();
  expect(canOpenNoteLinks(editor)).toBe(false);
});

test("a heading and a table cell take a link too", () => {
  const { editor } = write("", { type: "heading" });
  type(editor, "@b");
  expect(insertNoteLink(editor, note)).toBe(true);

  const table = write("", {
    content: {
      rows: [
        {
          cells: ["Cell", "Next"].map((content) => ({
            content,
            type: "tableCell",
          })),
        },
      ],
      type: "tableContent",
    },
    type: "table",
  } as DocumentBlock).editor;
  let end = 0;
  table.state.doc.descendants((node, pos) => {
    if (node.text === "Cell") end = pos + node.nodeSize;
  });
  table.view.dispatch(
    table.state.tr.setSelection(TextSelection.create(table.state.doc, end)),
  );
  type(table, " @b");
  expect(insertNoteLink(table, note)).toBe(true);
  expect(table.state.doc.textContent).toBe("Cell  Next");
});

test("an @ that was already there does not open the menu", () => {
  const { editor } = write("Call @sam about it");
  caret(editor, 9);
  expect(typed(editor)).toBeUndefined();
  type(editor, "!");
  expect(typed(editor)).toBeUndefined();
});

test("a closed menu stays closed until the next @", () => {
  const { editor } = write("");
  type(editor, "@b");
  closeNoteLinks(editor);
  type(editor, "al cony");
  expect(typed(editor)).toBeUndefined();
  type(editor, " @w");
  expect(typed(editor)).toBe("w");
});

test("Escape closes the menu, and other keys reach the list first", () => {
  const { editor, keys } = write("");
  keys.onKeyDown = vi.fn(() => true);
  const press = (key: string) => {
    const event = new KeyboardEvent("keydown", { cancelable: true, key });
    editor.view.dom.dispatchEvent(event);
    return event.defaultPrevented;
  };
  press("ArrowDown");
  expect(keys.onKeyDown).not.toHaveBeenCalled();
  type(editor, "@b");
  expect(press("Enter")).toBe(true);
  expect(keys.onKeyDown).toHaveBeenCalledOnce();
  expect(editor.state.doc.textContent).toBe("@b");
  press("Escape");
  expect(typed(editor)).toBeUndefined();
});

test("a picked note replaces what was typed, and undo brings it back", () => {
  const { editor } = write("See ");
  type(editor, "@balc");
  expect(insertNoteLink(editor, note)).toBe(true);
  const links: unknown[] = [];
  editor.state.doc.descendants((node) => {
    if (node.type.name === "contentReference") links.push(node.attrs.props);
  });
  expect(links).toEqual([
    {
      blockId: "",
      documentId: note.documentId,
      label: "",
      resolutionToken: "",
      targetKind: "document",
      url: note.href,
      version: 1,
    },
  ]);
  type(editor, "today");
  expect(editor.state.doc.textContent).toBe("See  today");
  expect(typed(editor)).toBeUndefined();
  editor.commands.undo();
  expect(editor.state.doc.textContent).toBe("See  ");
  editor.commands.undo();
  expect(editor.state.doc.textContent).toBe("See @balc");
  expect(typed(editor)).toBeUndefined();
});

test("a link in front of a space does not add a second one", () => {
  const { editor } = write("See  now");
  caret(editor, 4);
  type(editor, "@b");
  insertNoteLink(editor, note);
  expect(editor.state.doc.textContent).toBe("See  now");
  type(editor, "x");
  expect(editor.state.doc.textContent).toBe("See  xnow");
});

test.each([
  ["at the end of a word", 6, 6, "Garden @ plan", ""],
  ["after a space", 7, 7, "Garden @plan", ""],
  ["with a word selected", 7, 11, "Garden @plan", "plan"],
])("the toolbar opens the menu %s", (_, from, to, text, query) => {
  const { editor } = write("Garden plan");
  caret(editor, from, to);
  expect(openNoteLinks(editor)).toBe(true);
  expect(editor.state.doc.textContent).toBe(text);
  expect(typed(editor)).toBe(query);
});

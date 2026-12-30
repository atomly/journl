import type { Editor } from "@tiptap/core";
import { Selection } from "@tiptap/pm/state";
import { blockId } from "./block-id";
import { findBlock } from "./identity";
import { setCollapsed } from "./toggle";

/** What an app can read from an open note. */
export type NoteState = {
  /** Nothing is written in it. */
  empty: boolean;
  /** The words that are selected, or nothing. */
  selectedText: string;
};

/** Is a note empty, and what is selected. */
export function read(editor: Editor): NoteState {
  const { doc, selection } = editor.state;
  return {
    empty: editor.isEmpty,
    selectedText: doc.textBetween(selection.from, selection.to, "\n"),
  };
}

/** The words of a note, without markup. */
export function text(editor: Editor): string {
  const { doc } = editor.state;
  return doc.textBetween(0, doc.content.size, "\n");
}

/**
 * Put the cursor in a note, at the start or where it was. A key that is pressed
 * right after this already reaches the note.
 *
 * It does nothing if the note can't be edited now.
 */
export function startWriting(
  editor: Editor,
  at: "start" | "last cursor" = "last cursor",
) {
  if (editor.isDestroyed || !editor.isEditable) return;
  const { view } = editor;
  // First, because a view without the focus doesn't scroll to its cursor.
  view.focus();
  const { doc, selection, tr } = editor.state;
  view.dispatch(
    tr
      .setSelection(at === "start" ? Selection.atStart(doc) : selection)
      .scrollIntoView(),
  );
}

/**
 * Follow a link to a block: bring it into view at once and mark it for a
 * moment. It does nothing if the note does not have the block.
 */
export function goTo(editor: Editor, id: string) {
  const element = bringIntoView(editor, id, "instant");
  if (element) mark(element);
}

/**
 * Scroll to a block and put the cursor in it. This also opens the toggles
 * around it. The focus stays where it is, so that a phone does not open its
 * keyboard.
 *
 * @returns The block on the page, or nothing if the note does not have it.
 */
export function bringIntoView(
  editor: Editor,
  id: string,
  behavior: ScrollBehavior,
): HTMLElement | undefined {
  if (editor.isDestroyed) return;
  const { tr } = editor.state;
  const block = findBlock(tr.doc, id);
  if (!block) return;
  const { node, pos } = block;
  const $pos = tr.doc.resolve(pos);
  const around = Array.from({ length: $pos.depth }, (_, depth) =>
    $pos.node(depth + 1),
  ).filter(({ type }) => type.name === "betterEditorBlock");
  setCollapsed(tr, around.map(blockId), false);
  const cursor = Selection.findFrom(tr.doc.resolve(pos + 1), 1, true);
  if (cursor && cursor.from < pos + node.nodeSize) tr.setSelection(cursor);
  editor.view.dispatch(tr);
  const element = editor.view.nodeDOM(pos);
  if (!(element instanceof HTMLElement)) return;
  element.scrollIntoView({ behavior, block: "start" });
  return element;
}

/** An animation and not a class: it starts again for the same block. */
function mark(element: HTMLElement) {
  const marked = {
    backgroundColor: "color-mix(in srgb, var(--ring) 16%, transparent)",
    borderRadius: "0.35rem",
    outline: "2px solid var(--ring)",
    outlineOffset: "0.35rem",
  };
  element.animate(
    [
      marked,
      { ...marked, offset: 0.7 },
      {
        ...marked,
        backgroundColor: "transparent",
        outline: "2px solid transparent",
      },
    ],
    { duration: 2200, easing: "ease-out" },
  );
}

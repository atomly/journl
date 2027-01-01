import type { Editor } from "@tiptap/core";
import { Selection } from "@tiptap/pm/state";
import type { PointerEvent } from "react";
import { cursorBelowNote, gapCursorAtEnd } from "../engine/selection";

/** Elements that handle their own presses. */
const INTERACTIVE =
  'a,button,input,textarea,select,[contenteditable],[role="button"],[data-tiptap-controls]';

/**
 * Start writing when someone presses the blank space around an empty editor.
 *
 * An empty editor is one line tall, but the area around it often looks like a
 * full sheet of paper. Use this as the `onPointerDown` of that area. Once there
 * is writing, the browser places the cursor on its own. It can't do that below
 * a last card or divider, or in a note with only those, so there the cursor
 * goes below them.
 *
 * @param ignore - Selector for other content in that area, which is not blank.
 */
export function focusEmptyEditor(
  event: PointerEvent,
  editor: Editor | undefined,
  ignore?: string,
) {
  if (event.defaultPrevented || event.button !== 0 || !event.isPrimary) return;
  const { target } = event;
  if (!(target instanceof Element)) return;
  if (target.closest(INTERACTIVE) || (ignore && target.closest(ignore))) return;
  if (!editor || editor.isDestroyed || !editor.isEditable) return;
  if (editor.isEmpty) {
    editor.commands.focus("start");
    return;
  }
  const { doc, tr } = editor.state;
  const below = Selection.findFrom(doc.resolve(0), 1, true)
    ? cursorBelowNote(editor.view, event.clientY)
    : gapCursorAtEnd(doc);
  if (!below) return;
  editor.view.dispatch(tr.setSelection(below));
  // After the press, because the browser takes the focus away with it. Tiptap
  // waits as well, but does nothing if the editor still has the focus.
  requestAnimationFrame(() => {
    if (!editor.isDestroyed) editor.view.focus();
  });
}

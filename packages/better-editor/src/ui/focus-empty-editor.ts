import type { Editor } from "@tiptap/core";
import type { PointerEvent } from "react";

/** Elements that handle their own presses. */
const INTERACTIVE =
  'a,button,input,textarea,select,[contenteditable],[role="button"],[data-tiptap-controls]';

/**
 * Start writing when someone presses the blank space around an empty editor.
 *
 * An empty editor is one line tall, but the area around it often looks like a
 * full sheet of paper. Use this as the `onPointerDown` of that area. Once there
 * is writing, the browser places the cursor on its own.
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
  if (!editor || editor.isDestroyed || !editor.isEditable || !editor.isEmpty)
    return;
  editor.commands.focus("start");
}

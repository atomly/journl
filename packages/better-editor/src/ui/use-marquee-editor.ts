import type { Editor } from "@tiptap/core";
import { useContext, useEffect } from "react";
import {
  clearBlockSelection,
  hasBlockSelection,
  selectBlocks,
} from "../engine/block-selection";
import { blockAt } from "../engine/identity";
import { cursorBelowNote, nearestCursor } from "../engine/selection";
import { MarqueeContext } from "./block-marquee";
import { useEditorEditable } from "./use-editor-editable";

/**
 * How close a press is to text when it still means that text, in pixels. Wide
 * enough to start a selection a little beside a word or between two lines.
 */
const NEAR_TEXT = { x: 24, y: 10 };

/** Let the `BlockMarquee` around an editor, if any, select its blocks. */
export function useMarqueeEditor(editor: Editor | undefined) {
  const register = useContext(MarqueeContext);
  const editable = useEditorEditable(editor);
  useEffect(() => {
    if (!register || !editor || !editable) return;
    return register({
      clear() {
        const tr = clearBlockSelection(editor.state);
        if (tr) editor.view.dispatch(tr);
      },
      get dom() {
        return editor.view.dom;
      },
      focusSelection() {
        if (hasBlockSelection(editor.state)) editor.view.focus();
      },
      isBlank: (press) => isBlank(editor, press),
      get isEmpty() {
        return editor.isEmpty;
      },
      onUpdate(listener) {
        editor.on("update", listener);
        return () => void editor.off("update", listener);
      },
      placeCaret({ clientX, clientY }) {
        const { state, view } = editor;
        const found = view.posAtCoords({ left: clientX, top: clientY });
        const cursor =
          cursorBelowNote(view, clientY) ??
          (found && nearestCursor(state.doc.resolve(found.pos)));
        if (!cursor) return;
        // Tiptap's focus command waits for a frame, and would lose the next key.
        view.dispatch(state.tr.setSelection(cursor));
        view.focus();
      },
      select(first, last) {
        editor.view.dispatch(selectBlocks(editor.state, first, last));
      },
    });
  }, [editable, editor, register]);
}

function isBlank({ state, view }: Editor, press: MouseEvent) {
  const { target } = press;
  const body =
    target instanceof Element && target.closest("[data-better-editor-body]");
  if (!body) return true;
  // The second press of a double click selects a word, wherever it is.
  if (press.detail > 1) return false;
  // Tables, images and embedded notes have their own way to be selected.
  const id = body.closest<HTMLElement>("[data-block-id]")?.dataset.blockId;
  if (body.closest(".better-editor-tiptap") !== view.dom || !id) return false;
  if (!blockAt(state.doc, id).node.firstChild?.isTextblock) return false;
  const content = document.createRange();
  content.selectNodeContents(body);
  return ![...content.getClientRects()].some(
    (rect) =>
      rect.width > 0 &&
      press.clientX > rect.left - NEAR_TEXT.x &&
      press.clientX < rect.right + NEAR_TEXT.x &&
      press.clientY > rect.top - NEAR_TEXT.y &&
      press.clientY < rect.bottom + NEAR_TEXT.y,
  );
}

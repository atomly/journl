import type { Editor } from "@tiptap/core";
import { blockAt } from "../engine/identity";

/**
 * Show a see-through copy of a block at the mouse, as browsers do for their
 * own drags. Like there, its top left corner is at the pointer.
 *
 * @returns A function that moves it, and one that takes it away.
 */
export function showDragPicture(editor: Editor, id: string) {
  const block = editor.view.nodeDOM(blockAt(editor.state.doc, id).pos);
  const picture = document.createElement("div");
  // The first class has the styles of what is written in a note.
  picture.className = "better-editor-tiptap better-editor-drag-picture";
  picture.ariaHidden = "true";
  picture.inert = true;
  if (block instanceof HTMLElement) {
    picture.style.width = `${block.getBoundingClientRect().width}px`;
    picture.append(block.cloneNode(true));
  }
  document.body.append(picture);
  return {
    move({ x, y }: { x: number; y: number }) {
      picture.style.translate = `${x}px ${y}px`;
    },
    remove: () => picture.remove(),
  };
}

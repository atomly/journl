import type { Editor } from "@tiptap/core";
import { CellSelection } from "@tiptap/pm/tables";

/** Where some text is on screen, for a popup that belongs to it. */
export function textBox(
  editor: Editor,
  { from, to }: { from: number; to: number },
): DOMRect {
  const start = editor.view.coordsAtPos(from);
  const end = editor.view.coordsAtPos(to);
  return new DOMRect(
    Math.min(start.left, end.left),
    Math.min(start.top, end.top),
    Math.max(start.right, end.right) - Math.min(start.left, end.left),
    Math.max(start.bottom, end.bottom) - Math.min(start.top, end.top),
  );
}

/** Where the selection is on screen, for a popup that belongs to it. */
export function selectionBox(editor: Editor): DOMRect {
  if (editor.isDestroyed) return new DOMRect();
  const { selection } = editor.state;
  if (selection instanceof CellSelection) {
    const anchor = editor.view.nodeDOM(selection.$anchorCell.pos);
    const table =
      anchor instanceof HTMLElement ? anchor.closest("table") : null;
    if (table) {
      const rect = table.getBoundingClientRect();
      // Keep both top and bottom placements outside the cell/axis controls.
      return new DOMRect(
        rect.left,
        rect.top - 28,
        rect.width,
        rect.height + 56,
      );
    }
  }
  return textBox(editor, selection);
}

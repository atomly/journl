import type { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { selectedBlock } from "./commands";
import { blockAt } from "./identity";

/**
 * Bring back what someone typed for a format, such as the "# " that just
 * became a heading. The cursor stays behind it.
 *
 * Tiptap brings the text back, but it replaces the whole block, and the cursor
 * then moves to the next one.
 *
 * @returns Whether there was a format to take back.
 */
export function takeBackFormatting(editor: Editor): boolean {
  if (!editor.can().undoInputRule()) return false;
  const { selection } = editor.state;
  const line = selectedBlock(editor.state);
  const above = line?.index ? line.siblings.child(line.index - 1) : null;
  const afterCursor =
    selection.$from.parent.content.size - selection.$from.parentOffset;
  return editor
    .chain()
    .undoInputRule()
    .command(({ tr }) => {
      const ids = new Set<string>();
      tr.doc.descendants(({ attrs, type }) => {
        if (type.name === "betterEditorBlock") ids.add(attrs.id);
      });
      // "---" adds a line below the divider. That line is gone again, and the
      // block above it is the "---".
      const id = [line?.id, above?.attrs.id].find((item) => ids.has(item));
      if (!id) return true;
      const { node, pos } = blockAt(tr.doc, id);
      if (!node.firstChild?.isTextblock) return true;
      const end = pos + 2 + node.firstChild.content.size;
      tr.setSelection(TextSelection.create(tr.doc, end - afterCursor));
      return true;
    })
    .run();
}

import { type Editor, Extension } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { type EditorState, Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { hasBlockSelection } from "./block-selection";
import { selectedBlocks } from "./commands";

/** Whether the blocks with the selection are marked, or nothing is. */
export type BlockMark = "blocks" | "nothing";

const key = new PluginKey<BlockMark | undefined>("better-editor-mark");

/**
 * Mark the selected blocks, also while only something inside them is selected,
 * such as a cell of a table. `undefined` marks what is selected again.
 *
 * It isn't part of the document, so it saves nothing and can't be undone.
 */
export function markBlocks(editor: Editor, mark?: BlockMark) {
  if (editor.isDestroyed || key.getState(editor.state) === mark) return;
  editor.view.dispatch(editor.state.tr.setMeta(key, { mark }));
}

/** Everything selected that the browser doesn't show: blocks, and mentions. */
function marksOf(state: EditorState, only?: BlockMark) {
  const marks: Decoration[] = [];
  if (only === "nothing") return marks;
  const mark = (node: Node, pos: number) =>
    marks.push(
      Decoration.node(pos, pos + node.nodeSize, { "data-selected": "" }),
    );
  if (only === "blocks" || hasBlockSelection(state)) {
    for (const { node, pos } of selectedBlocks(state)) mark(node, pos);
    return marks;
  }
  const { from, to } = state.selection;
  state.doc.nodesBetween(from, to, (node, pos, parent) => {
    if (pos < from || pos + node.nodeSize > to) return;
    if (!node.isAtom || node.isText) return;
    if (node.isInline) mark(node, pos);
    else if (parent) mark(parent, pos - 1);
  });
  return marks;
}

/** Puts `data-selected` on what is selected, where the browser shows nothing. */
export const selectionMarkExtension = Extension.create({
  addProseMirrorPlugins: () => [
    new Plugin<BlockMark | undefined>({
      key,
      props: {
        decorations: (state) =>
          DecorationSet.create(state.doc, marksOf(state, key.getState(state))),
      },
      state: {
        apply(transaction, mark) {
          const change: { mark?: BlockMark } | undefined =
            transaction.getMeta(key);
          return change ? change.mark : mark;
        },
        init: () => undefined,
      },
    }),
  ],
  name: "better-editor-selection-mark",
});

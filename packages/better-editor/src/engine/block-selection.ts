import { Extension } from "@tiptap/core";
import {
  type EditorState,
  Plugin,
  TextSelection,
  type Transaction,
} from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { selectedBlocks } from "./commands";
import { blockAt } from "./identity";
import { BlockRangeSelection } from "./selection";

/**
 * Select every block from one to another, with the blocks inside them.
 *
 * Blocks at different depths are selected from their nearest shared level, so a
 * block is never selected without the ones it contains.
 */
export function selectBlocks(
  state: EditorState,
  fromId: string,
  toId: string,
): Transaction {
  const ends = [blockAt(state.doc, fromId), blockAt(state.doc, toId)];
  const start = Math.min(...ends.map(({ pos }) => pos));
  const end = Math.max(...ends.map(({ node, pos }) => pos + node.nodeSize));
  return state.tr.setSelection(
    BlockRangeSelection.create(state.doc, start, end),
  );
}

/** Whether whole blocks are selected, rather than text or one block. */
export function hasBlockSelection(state: Pick<EditorState, "selection">) {
  return state.selection instanceof BlockRangeSelection;
}

/**
 * Leave a selection of whole blocks for a cursor at the start of the first one
 * or at the end of the last one.
 */
export function clearBlockSelection(
  state: EditorState,
  at: "start" | "end" = "start",
): Transaction | null {
  if (!hasBlockSelection(state)) return null;
  const last = selectedBlocks(state).at(-1);
  // The end of the text of the last block, before the blocks inside it.
  const end = last?.node.firstChild
    ? last.pos + last.node.firstChild.nodeSize
    : state.selection.to;
  return state.tr.setSelection(
    at === "start"
      ? TextSelection.near(state.doc.resolve(state.selection.from))
      : TextSelection.near(state.doc.resolve(end), -1),
  );
}

/**
 * Marks selected blocks, and the blocks inside them, with
 * `data-block-selected`.
 */
export const blockSelectionExtension = Extension.create({
  addProseMirrorPlugins: () => [
    new Plugin({
      props: {
        decorations(state) {
          if (!hasBlockSelection(state)) return null;
          const { from, to } = state.selection;
          const selected: Decoration[] = [];
          state.doc.nodesBetween(from, to, (node, pos) => {
            if (
              node.type.name === "betterEditorBlock" &&
              pos >= from &&
              pos + node.nodeSize <= to
            )
              selected.push(
                Decoration.node(pos, pos + node.nodeSize, {
                  "data-block-selected": "",
                }),
              );
            return !node.isTextblock;
          });
          return DecorationSet.create(state.doc, selected);
        },
      },
    }),
  ],
  name: "better-editor-block-selection",
});

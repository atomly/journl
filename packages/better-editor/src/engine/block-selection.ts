import { Extension } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import {
  type EditorState,
  NodeSelection,
  Plugin,
  TextSelection,
  type Transaction,
} from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { selectedBlocks } from "./commands";
import { blockAt } from "./identity";
import { BlockSelection, nearestCursor } from "./selection";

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
  return state.tr.setSelection(BlockSelection.create(state.doc, start, end));
}

/** Whether one or more whole blocks are selected, and not their text. */
export function hasBlockSelection(state: Pick<EditorState, "selection">) {
  return state.selection instanceof BlockSelection;
}

/** Take away a selection of whole blocks. The cursor goes to the nearest text. */
export function clearBlockSelection(state: EditorState): Transaction | null {
  if (!hasBlockSelection(state)) return null;
  const cursor = nearestCursor(state.selection.$from);
  return cursor ? state.tr.setSelection(cursor) : null;
}

/**
 * Go from the selected blocks to the start of the text of the first one, or to
 * the end of the text of the last one.
 *
 * @returns Nothing if that block has no text, such as a card.
 */
export function leaveBlockSelection(
  state: EditorState,
  at: "start" | "end" = "start",
): Transaction | null {
  if (!hasBlockSelection(state)) return null;
  const block = selectedBlocks(state).at(at === "start" ? 0 : -1);
  const body = block?.node.firstChild;
  if (!block || !body || body.isAtom) return null;
  const start = block.pos + 1;
  return state.tr.setSelection(
    at === "start"
      ? TextSelection.near(state.doc.resolve(start))
      : // Before the blocks inside it.
        TextSelection.near(state.doc.resolve(start + body.nodeSize), -1),
  );
}

/**
 * Add the block above or below to the selected ones, or take the last added one
 * away again. The block that was selected first stays.
 *
 * It selects what a box over the same blocks would: with a nested block comes
 * everything up to the nearest level that the blocks share.
 *
 * @returns Nothing at the start or the end of the note.
 */
export function extendBlockSelection(
  state: EditorState,
  direction: -1 | 1,
): Transaction | null {
  const blocks = selectedBlocks(state);
  const first = blocks[0];
  const last = blocks.at(-1);
  if (!first || !last) return null;
  const upwards =
    blocks.length > 1
      ? state.selection.anchor > state.selection.head
      : direction === -1;
  const next = blockBeside(state.doc, (upwards ? first : last).pos, direction);
  if (!next) return null;
  const anchor = upwards ? last : first;
  const ends = [anchor.pos, anchor.pos + anchor.node.nodeSize] as const;
  return state.tr.setSelection(
    next.pos < anchor.pos
      ? BlockSelection.create(state.doc, ends[1], next.pos)
      : BlockSelection.create(
          state.doc,
          ends[0],
          Math.max(ends[1], next.pos + next.node.nodeSize),
        ),
  );
}

/** The next block at the same level, or else at the level around it. */
function blockBeside(doc: Node, pos: number, direction: -1 | 1) {
  const $pos = doc.resolve(pos);
  for (let { depth } = $pos; depth >= 0; depth -= 2) {
    const group = $pos.node(depth);
    const index = $pos.index(depth) + direction;
    const node = group.maybeChild(index);
    if (node) return { node, pos: $pos.posAtIndex(index, depth) };
    if (direction === -1 && depth)
      return { node: $pos.node(depth - 1), pos: $pos.before(depth - 1) };
  }
}

/** The whole block, if a node is a block or all that is in one. */
function wholeBlock({ selection }: EditorState) {
  if (!(selection instanceof NodeSelection)) return;
  const { $from, node } = selection;
  if (node.type.name === "betterEditorBlock")
    return BlockSelection.at($from.doc, $from.pos);
  if ($from.parent.type.name === "betterEditorBlock")
    return BlockSelection.at($from.doc, $from.before());
}

/**
 * Makes each selection of whole blocks a `BlockSelection`, and marks these
 * blocks and the ones inside them with `data-block-selected`.
 */
export const blockSelectionExtension = Extension.create({
  addProseMirrorPlugins: () => [
    new Plugin({
      // ProseMirror selects a single node in its own way, for example after a
      // click on a card.
      appendTransaction(_transactions, _before, state) {
        const selection = wholeBlock(state);
        return selection && state.tr.setSelection(selection);
      },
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
        // ProseMirror would only show the line where the selection ends.
        handleScrollToSelection(view) {
          if (!hasBlockSelection(view.state)) return false;
          const { $head, from, head } = view.state.selection;
          const last = head === from ? null : $head.nodeBefore;
          const block = view.nodeDOM(head - (last?.nodeSize ?? 0));
          if (!(block instanceof Element)) return false;
          block.scrollIntoView({ block: "nearest", inline: "nearest" });
          return true;
        },
      },
    }),
  ],
  name: "better-editor-block-selection",
});

import { type Editor, Extension } from "@tiptap/core";
import { Fragment, type Node, Slice } from "@tiptap/pm/model";
import {
  type EditorState,
  NodeSelection,
  Plugin,
  PluginKey,
  type Transaction,
} from "@tiptap/pm/state";
import { BlockDropLine } from "./block-drop-line";
import { blockBodyAtPointer } from "./block-hit-test";
import { blockId } from "./block-id";
import { editBlocks, selectedBlocks } from "./commands";
import { createEditorId } from "./id";
import { blockAt, copySlice } from "./identity";
import { closeEditorHistory } from "./metadata";
import { BlockRangeSelection } from "./selection";

/** The handle of a block is beside the text, this far from it at most. */
const HANDLE_ROOM = 64;
/** A finger can leave the text on the other side by this much. */
const EDGE_ROOM = 16;

type Landing = {
  /** The block that the line is drawn above or below. */
  id: string;
  after: boolean;
};
type BlockDrag = {
  /** Another drag of the same blocks has another key. */
  key: string;
  /** The dragged blocks, from top to bottom. Their nested blocks come along. */
  ids: readonly string[];
  /** Where a drop puts them. Without it, a drop changes nothing. */
  landing?: Landing;
};
type Point = { x: number; y: number };

const key = new PluginKey<BlockDrag | null>("better-editor-block-drag");

/** What is dragged in this editor and where it will land, if anything is. */
export function blockDrag(editor: Editor): BlockDrag | undefined {
  return key.getState(editor.state) ?? undefined;
}

function change(editor: Editor, drag: BlockDrag | null) {
  editor.view.dispatch(editor.state.tr.setMeta(key, drag));
}

/**
 * Start to drag a block. If it is one of several selected blocks, all of them
 * come along. Nothing in the document changes until the drop.
 */
export function startBlockDrag(
  editor: Editor,
  id: string,
): BlockDrag | undefined {
  if (!editor.isEditable) return;
  const selected = selectedBlocks(editor.state).map((block) => block.id);
  change(editor, {
    ids: selected.includes(id) ? selected : [id],
    key: createEditorId(),
  });
  return blockDrag(editor);
}

/**
 * Tell where the pointer is. The line follows it.
 *
 * @param point - Leave it out when the pointer left the editor.
 */
export function moveBlockDrag(
  editor: Editor,
  point: Point | undefined,
  { copy = false } = {},
): void {
  const drag = blockDrag(editor);
  if (!drag) return;
  const landing = point && landingAt(editor, drag.ids, point, copy);
  if (
    landing?.id !== drag.landing?.id ||
    landing?.after !== drag.landing?.after
  )
    change(editor, { ...drag, landing });
}

/** End the drag without a drop. Does nothing if there is none. */
export function cancelBlockDrag(editor: Editor): void {
  if (blockDrag(editor)) change(editor, null);
}

/**
 * End the drag, and put the blocks where the line is. It is one step for undo.
 *
 * @param options.copy - Leave the dragged blocks, and add copies with new IDs.
 */
export function dropBlockDrag(editor: Editor, { copy = false } = {}): void {
  const drag = blockDrag(editor);
  if (!drag) return;
  cancelBlockDrag(editor);
  if (!drag.landing || !editor.isEditable) return;
  // Somebody else can have moved the line's block into a dragged one.
  if (!copy && isInside(editor.state.doc, drag.landing.id, drag.ids)) return;
  const { state, view } = editor;
  const tr = closeEditorHistory(state.tr);
  if (copy) {
    const { node, pos } = blockAt(state.doc, drag.landing.id);
    const at = pos + (drag.landing.after ? node.nodeSize : 0);
    const nodes = drag.ids.map((id) => blockAt(state.doc, id).node);
    const { content } = copySlice(
      new Slice(Fragment.from(nodes), 0, 0),
      createEditorId,
    );
    tr.insert(at, content);
    selectSiblings(tr, at, at + content.size);
  } else {
    let { afterId, parentId } = placeOf(state.doc, drag.landing, drag.ids);
    const moves = drag.ids.map((id) => {
      const move = { afterId, id, parentId, type: "move" as const };
      afterId = id;
      return move;
    });
    editBlocks(tr, moves, drag.ids[0]);
    const [first, last] = [drag.ids[0], drag.ids.at(-1)];
    if (first && last && first !== last) {
      const end = blockAt(tr.doc, last);
      selectSiblings(
        tr,
        blockAt(tr.doc, first).pos,
        end.pos + end.node.nodeSize,
      );
    }
  }
  view.dispatch(tr.scrollIntoView());
  view.dispatch(closeEditorHistory(view.state.tr));
}

/** Select the block that starts at `from`, or all blocks up to `to`. */
function selectSiblings(tr: Transaction, from: number, to: number) {
  tr.setSelection(
    tr.doc.nodeAt(from)?.nodeSize === to - from
      ? NodeSelection.create(tr.doc, from)
      : BlockRangeSelection.create(tr.doc, from, to),
  );
}

/** Find the row at the height of the pointer, and the nearer edge of it. */
function landingAt(
  editor: Editor,
  ids: readonly string[],
  { x, y }: Point,
  copy: boolean,
): Landing | undefined {
  const root = editor.view.dom;
  const { bottom, left, right, top } = root.getBoundingClientRect();
  if (x < left - HANDLE_ROOM || x > right + EDGE_ROOM || y < top || y > bottom)
    return;
  const body = blockBodyAtPointer(root, undefined, y);
  const id = body?.closest<HTMLElement>("[data-block-id]")?.dataset.blockId;
  if (!body || !id || !hasBlocks(editor.state, [id])) return;
  if (!copy && isInside(editor.state.doc, id, ids)) return;
  const row = body.getBoundingClientRect();
  return { after: y >= row.top + row.height / 2, id };
}

/** Whether a block is one of these, or nested in one of them. */
function isInside(doc: Node, id: string, ids: readonly string[]) {
  const { pos } = blockAt(doc, id);
  return ids.some((outer) => {
    const { node, pos: start } = blockAt(doc, outer);
    return pos >= start && pos < start + node.nodeSize;
  });
}

function hasBlocks(state: EditorState, ids: readonly string[]) {
  try {
    for (const id of ids) blockAt(state.doc, id);
    return true;
  } catch {
    return false;
  }
}

/** The place of a landing in the tree, as if the dragged blocks were gone. */
function placeOf(doc: Node, { after, id }: Landing, ids: readonly string[]) {
  const at = doc.resolve(blockAt(doc, id).pos);
  const parentId = at.depth ? blockId(at.node(at.depth - 1)) : null;
  if (after) return { afterId: id, parentId };
  let index = at.index() - 1;
  while (index >= 0 && ids.includes(blockId(at.parent.child(index)))) index--;
  return {
    afterId: index < 0 ? null : blockId(at.parent.child(index)),
    parentId,
  };
}

/**
 * The one place that knows what is dragged and where it will land. A mouse and
 * a finger report to it, the line is drawn from it, and the drop uses it.
 *
 * It isn't part of the document, so a drag saves nothing before its drop.
 */
export const blockDragExtension = Extension.create({
  addProseMirrorPlugins() {
    const line = new BlockDropLine();
    return [
      new Plugin<BlockDrag | null>({
        key,
        state: {
          apply(transaction, drag, _, after) {
            const meta: BlockDrag | null | undefined = transaction.getMeta(key);
            const next = meta === undefined ? drag : meta;
            if (!next || !transaction.docChanged) return next;
            // Somebody else can remove a dragged block, or the one at the line.
            if (!hasBlocks(after, next.ids)) return null;
            const { landing } = next;
            return landing && !hasBlocks(after, [landing.id])
              ? { ...next, landing: undefined }
              : next;
          },
          init: () => null,
        },
        view() {
          return {
            destroy: () => line.hide(),
            update(view) {
              const landing = key.getState(view.state)?.landing;
              if (!landing) return line.hide();
              const block = view.nodeDOM(
                blockAt(view.state.doc, landing.id).pos,
              );
              if (block instanceof HTMLElement)
                line.show(view, block, landing.after);
            },
          };
        },
      }),
    ];
  },
  name: "better-editor-block-drag",
});

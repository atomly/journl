import { type Editor, Extension } from "@tiptap/core";
import { Fragment, type Node, Slice } from "@tiptap/pm/model";
import {
  type EditorState,
  NodeSelection,
  Plugin,
  PluginKey,
  type Transaction,
} from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { BlockDropLine } from "./block-drop-line";
import { blockBodyAtPointer } from "./block-hit-test";
import { blockId } from "./block-id";
import { blocksOfHandle, editBlocks } from "./commands";
import { createEditorId } from "./id";
import { blockAt, copySlice } from "./identity";
import { BlockRangeSelection } from "./selection";
import { asOneStep } from "./undo-step";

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
  /** The dragged blocks, from top to bottom. Their nested blocks come along. */
  ids: readonly string[];
  /** Whether a drop leaves them, and adds copies with new IDs. */
  copy: boolean;
  /** Where a drop puts them. Without it, a drop changes nothing. */
  landing?: Landing;
};
/** The browser drags selected text, or something else that can be selected. */
type NativeDrag = "native";
type Point = { x: number; y: number };

const key = new PluginKey<BlockDrag | NativeDrag | null>(
  "better-editor-block-drag",
);

/** Whether something of this note is being dragged: blocks, or its text. */
export function isDragging(editor: Editor): boolean {
  return Boolean(key.getState(editor.state));
}

/** Which blocks are dragged and where they will land, if any are. */
export function blockDrag({ state }: { state: EditorState }) {
  const drag = key.getState(state);
  return drag === "native" ? undefined : (drag ?? undefined);
}

function change(view: EditorView, drag: BlockDrag | NativeDrag | null) {
  view.dispatch(view.state.tr.setMeta(key, drag));
}

function endNativeDrag(view: EditorView) {
  if (key.getState(view.state) === "native") change(view, null);
}

/**
 * Start to drag a block. If it is part of what is selected, all of that comes
 * along. Nothing in the document changes until the drop.
 *
 * @returns Whether it started. It doesn't in a note that can't be edited.
 */
export function startBlockDrag(editor: Editor, id: string): boolean {
  if (!editor.isEditable) return false;
  change(editor.view, { copy: false, ids: blocksOfHandle(editor.state, id) });
  return true;
}

/** Tell where the pointer is. The line follows it. */
export function moveBlockDrag(
  editor: Editor,
  point: Point,
  { copy = false } = {},
): void {
  const drag = blockDrag(editor);
  if (!drag) return;
  const landing = landingAt(editor, drag.ids, point, copy);
  if (
    copy !== drag.copy ||
    landing?.id !== drag.landing?.id ||
    landing?.after !== drag.landing?.after
  )
    change(editor.view, { ...drag, copy, landing });
}

/** End the drag without a drop. Does nothing if there is none. */
export function cancelBlockDrag(editor: Editor): void {
  if (blockDrag(editor)) change(editor.view, null);
}

/** End the drag, and put the blocks where the line is, as one step for undo. */
export function dropBlockDrag(editor: Editor): void {
  const drag = blockDrag(editor);
  if (!drag) return;
  cancelBlockDrag(editor);
  if (!drag.landing || !editor.isEditable) return;
  // Somebody else can have moved the line's block into a dragged one.
  if (!drag.copy && isInside(editor.state.doc, drag.landing.id, drag.ids))
    return;
  const { state, view } = editor;
  const tr = asOneStep(state.tr);
  if (drag.copy) {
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
}

/** Select the block that starts at `from`, or all blocks up to `to`. */
function selectSiblings(tr: Transaction, from: number, to: number) {
  tr.setSelection(
    tr.doc.nodeAt(from)?.nodeSize === to - from
      ? NodeSelection.create(tr.doc, from)
      : BlockRangeSelection.create(tr.doc, from, to),
  );
}

/**
 * Find the row at the height of the pointer, and the nearer edge of it. Below
 * the note it is the end of the note.
 */
function landingAt(
  editor: Editor,
  ids: readonly string[],
  { x, y }: Point,
  copy: boolean,
): Landing | undefined {
  const root = editor.view.dom;
  const { bottom, left, right, top } = root.getBoundingClientRect();
  if (x < left - HANDLE_ROOM || x > right + EDGE_ROOM || y < top) return;
  const { doc } = editor.state;
  // The last pixel of the note can be outside of every row.
  if (y > bottom - 1) {
    // The room below the note is its end, unless another note is there.
    const last = doc.lastChild && blockId(doc.lastChild);
    if (!last || isOverNote({ x, y })) return;
    return copy || !isInside(doc, last, ids)
      ? { after: true, id: last }
      : undefined;
  }
  const body = blockBodyAtPointer(root, undefined, y);
  const id = body?.closest<HTMLElement>("[data-block-id]")?.dataset.blockId;
  if (!body || !id || !hasBlocks(editor.state, [id])) return;
  if (!copy && isInside(doc, id, ids)) return;
  const row = body.getBoundingClientRect();
  return { after: y >= row.top + row.height / 2, id };
}

function isOverNote({ x, y }: Point) {
  return document
    .elementsFromPoint(x, y)
    .some((element) => element.closest(".better-editor-tiptap"));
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
 * a finger report to it, the line is drawn from it, and the drop uses it. It
 * also hears when the browser drags text, but the browser decides where that
 * lands.
 *
 * It isn't part of the document, so a drag saves nothing before its drop.
 */
export const blockDragExtension = Extension.create({
  addProseMirrorPlugins() {
    const line = new BlockDropLine();
    return [
      new Plugin<BlockDrag | NativeDrag | null>({
        key,
        props: {
          handleDOMEvents: {
            dragend: endNativeDrag,
            dragstart: (view) => change(view, "native"),
            drop: endNativeDrag,
            // The end isn't heard if somebody else removed the dragged text.
            pointerdown: endNativeDrag,
          },
        },
        state: {
          apply(transaction, drag, _, after) {
            const meta: BlockDrag | NativeDrag | null | undefined =
              transaction.getMeta(key);
            const next = meta === undefined ? drag : meta;
            if (!next || next === "native" || !transaction.docChanged)
              return next;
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
              const landing = blockDrag(view)?.landing;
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

import { GapCursor } from "@tiptap/pm/gapcursor";
import type { Node, ResolvedPos, Slice } from "@tiptap/pm/model";
import {
  type EditorState,
  Selection,
  type SelectionBookmark,
  SelectionRange,
  TextSelection,
  type Transaction,
} from "@tiptap/pm/state";
import type { Mappable } from "@tiptap/pm/transform";
import { blockId } from "./block-id";
import { blockAt } from "./identity";

/**
 * One or more whole neighbouring blocks, with everything inside them.
 *
 * Another person can remove the selected blocks at any time, so mapping falls
 * back to a cursor nearby instead of failing.
 */
export class BlockRangeSelection extends Selection {
  /** Yjs collaboration stores this to restore the selection after an edit. */
  readonly depth: number;

  private constructor($anchor: ResolvedPos, $head: ResolvedPos) {
    super($anchor, $head, [
      new SelectionRange($anchor.min($head), $anchor.max($head)),
    ]);
    this.depth = $anchor.depth;
  }

  /**
   * Select the blocks from one position to another. Positions at different
   * depths select from their nearest shared level.
   *
   * @throws RangeError - When there is no block between the positions.
   */
  static create(doc: Node, anchor: number, head: number) {
    const $from = doc.resolve(Math.min(anchor, head));
    const end = Math.max(anchor, head);
    let depth = $from.depth;
    while (
      depth > 0 &&
      (!isBlockGroup($from.node(depth)) || $from.end(depth) < end)
    )
      depth--;
    const $start = doc.resolve($from.posAtIndex($from.index(depth), depth));
    const $to = doc.resolve(end);
    const $end = doc.resolve($to.posAtIndex($to.indexAfter(depth), depth));
    if ($start.pos >= $end.pos) throw new RangeError("No blocks to select");
    return anchor > head
      ? new BlockRangeSelection($end, $start)
      : new BlockRangeSelection($start, $end);
  }

  static override fromJSON(doc: Node, json: { anchor: number; head: number }) {
    return BlockRangeSelection.create(doc, json.anchor, json.head);
  }

  override toJSON() {
    return {
      anchor: this.anchor,
      depth: this.depth,
      head: this.head,
      type: "nodeRange",
    };
  }

  override eq(other: Selection) {
    return (
      other instanceof BlockRangeSelection &&
      other.anchor === this.anchor &&
      other.head === this.head
    );
  }

  override map(doc: Node, mapping: Mappable) {
    return this.getBookmark().map(mapping).resolve(doc);
  }

  override getBookmark() {
    return blockRangeBookmark(this.anchor, this.head);
  }

  /** Removing every child of a block also removes the group around them. */
  override replace(tr: Transaction, content?: Slice) {
    if (content?.size) return super.replace(tr, content);
    const { $from, $to, depth } = this;
    const all = $from.pos === $from.start() && $to.pos === $from.end();
    const from = all && depth ? $from.before() : $from.pos;
    tr.delete(from, all && depth ? $from.after() : $to.pos);
    tr.setSelection(Selection.near(tr.doc.resolve(from), -1));
  }
}
BlockRangeSelection.prototype.visible = false;
// Yjs collaboration restores a selection of whole blocks by this name.
try {
  Selection.jsonID("nodeRange", BlockRangeSelection);
} catch (error) {
  // A name can only be registered once, but hot reload runs this file again.
  if (!(error instanceof RangeError)) throw error;
}

function isBlockGroup(node: Node) {
  return node.type.name === "doc" || node.type.name === "betterEditorChildren";
}

function blockRangeBookmark(anchor: number, head: number): SelectionBookmark {
  return {
    // Blocks added right before or after the selection stay out of it.
    map: (mapping) => {
      const forward = anchor < head ? 1 : -1;
      return blockRangeBookmark(
        mapping.map(anchor, forward),
        mapping.map(head, -forward),
      );
    },
    resolve: (doc) => {
      try {
        return BlockRangeSelection.create(doc, anchor, head);
      } catch {
        const pos = Math.min(anchor, head, doc.content.size);
        return Selection.near(doc.resolve(pos));
      }
    },
  };
}

/** Native bookmark resolution validates the gap and rejects unsupported positions. */
export function gapCursorAtEnd(doc: Node): GapCursor | undefined {
  const selection = new GapCursor(doc.resolve(doc.content.size))
    .getBookmark()
    .resolve(doc);
  return selection instanceof GapCursor ? selection : undefined;
}

/** The nearest place to write: text, or below everything if there is none. */
export function nearestCursor($pos: ResolvedPos): Selection | undefined {
  return (
    Selection.findFrom($pos, 1, true) ??
    Selection.findFrom($pos, -1, true) ??
    gapCursorAtEnd($pos.doc)
  );
}

/** Replacing a body or the document cannot map text offsets through deleted
 * positions. Anchor each endpoint to the stable block that owns its text. */
export function restoreBlockSelection(before: EditorState, tr: Transaction) {
  if (before.selection instanceof BlockRangeSelection) {
    const first = before.doc.nodeAt(before.selection.from);
    const last = before.doc.resolve(before.selection.to).nodeBefore;
    if (
      first?.type.name !== "betterEditorBlock" ||
      last?.type.name !== "betterEditorBlock"
    )
      return false;
    const a = blockAt(tr.doc, first.attrs.id).pos;
    const end = blockAt(tr.doc, last.attrs.id);
    const h = end.pos + end.node.nodeSize;
    const backward = before.selection.anchor > before.selection.head;
    tr.setSelection(
      BlockRangeSelection.create(tr.doc, backward ? h : a, backward ? a : h),
    );
    return true;
  }
  if (!(before.selection instanceof TextSelection)) return false;
  const point = (pos: number) => {
    const $pos = before.doc.resolve(pos);
    for (let depth = $pos.depth; depth > 0; depth--)
      if ($pos.node(depth).type.name === "betterEditorBlock")
        return {
          id: blockId($pos.node(depth)),
          offset: pos - $pos.before(depth),
        };
    return null;
  };
  const anchor = point(before.selection.anchor);
  const head = point(before.selection.head);
  if (!anchor || !head) return false;
  const a = blockAt(tr.doc, anchor.id).pos + anchor.offset;
  const h = blockAt(tr.doc, head.id).pos + head.offset;
  if (
    !tr.doc.resolve(a).parent.isTextblock ||
    !tr.doc.resolve(h).parent.isTextblock
  )
    return false;
  tr.setSelection(TextSelection.create(tr.doc, a, h));
  return true;
}

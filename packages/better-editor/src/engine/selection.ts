import { GapCursor } from "@tiptap/pm/gapcursor";
import type { Node, ResolvedPos, Slice } from "@tiptap/pm/model";
import {
  AllSelection,
  type EditorState,
  NodeSelection,
  Selection,
  type SelectionBookmark,
  SelectionRange,
  TextSelection,
  type Transaction,
} from "@tiptap/pm/state";
import { CellSelection } from "@tiptap/pm/tables";
import type { Mappable } from "@tiptap/pm/transform";
import type { EditorView } from "@tiptap/pm/view";
import { blockId } from "./block-id";
import { findBlock } from "./identity";

/**
 * One or more whole neighbouring blocks, with everything inside them. Any
 * selection of whole blocks is one of these, however it was made.
 *
 * Another person can remove the selected blocks at any time, so mapping falls
 * back to a cursor nearby instead of failing.
 */
export class BlockSelection extends Selection {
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
      ? new BlockSelection($end, $start)
      : new BlockSelection($start, $end);
  }

  /** Select the block that starts at `pos`. */
  static at(doc: Node, pos: number) {
    const block = doc.nodeAt(pos);
    if (!block) throw new RangeError("No block to select");
    return BlockSelection.create(doc, pos, pos + block.nodeSize);
  }

  /** Select the blocks between two positions, in the same direction as these. */
  reselect(doc: Node, start: number, end: number) {
    return this.anchor > this.head
      ? BlockSelection.create(doc, end, start)
      : BlockSelection.create(doc, start, end);
  }

  static override fromJSON(doc: Node, json: { anchor: number; head: number }) {
    return BlockSelection.create(doc, json.anchor, json.head);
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
      other instanceof BlockSelection &&
      other.anchor === this.anchor &&
      other.head === this.head
    );
  }

  override map(doc: Node, mapping: Mappable) {
    return this.getBookmark().map(mapping).resolve(doc);
  }

  override getBookmark() {
    return blockBookmark(this.anchor, this.head);
  }

  /** The blocks themselves, without the ones around them. */
  override content() {
    return this.$from.doc.slice(this.from, this.to);
  }

  /**
   * Removing every child of a block also removes the group around them.
   *
   * The cursor stays on the side that the blocks were selected from, which for a
   * box is above them, so that another Backspace or Delete goes on from there.
   */
  override replace(tr: Transaction, content?: Slice) {
    if (content?.size) return super.replace(tr, content);
    const { $from, $to, depth } = this;
    const all = $from.pos === $from.start() && $to.pos === $from.end();
    const from = all && depth ? $from.before() : $from.pos;
    tr.delete(from, all && depth ? $from.after() : $to.pos);
    const side = this.anchor > this.head ? 1 : -1;
    tr.setSelection(Selection.near(tr.doc.resolve(from), side));
  }
}
BlockSelection.prototype.visible = false;
// Yjs collaboration restores a selection of whole blocks by this name.
try {
  Selection.jsonID("nodeRange", BlockSelection);
} catch (error) {
  // A name can only be registered once, but hot reload runs this file again.
  if (!(error instanceof RangeError)) throw error;
}

function isBlockGroup(node: Node) {
  return node.type.name === "doc" || node.type.name === "betterEditorChildren";
}

function blockBookmark(anchor: number, head: number): SelectionBookmark {
  return {
    // Blocks added right before or after the selection stay out of it.
    map: (mapping) => {
      const forward = anchor < head ? 1 : -1;
      return blockBookmark(
        mapping.map(anchor, forward),
        mapping.map(head, -forward),
      );
    },
    resolve: (doc) => {
      try {
        return BlockSelection.create(doc, anchor, head);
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

/**
 * The cursor for a press below the last block, if that block has no text, such
 * as a card or a divider. A new line can start there.
 */
export function cursorBelowNote(
  view: EditorView,
  clientY: number,
): Selection | undefined {
  const { doc } = view.state;
  const last = view.nodeDOM(doc.content.size - (doc.lastChild?.nodeSize ?? 0));
  if (!(last instanceof Element)) return;
  if (clientY <= last.getBoundingClientRect().bottom) return;
  return gapCursorAtEnd(doc);
}

/**
 * Put the selection back after a change that moved or rebuilt its blocks.
 *
 * A position can't follow such a change, so this goes by block and offset. If
 * the block is gone, the cursor goes to the end of the text above it.
 */
export function restoreSelection(
  before: Pick<EditorState, "doc" | "selection">,
  tr: Transaction,
) {
  const { doc, selection } = before;
  if (selection instanceof BlockSelection) {
    const first = doc.nodeAt(selection.from);
    const last = doc.resolve(selection.to).nodeBefore;
    const start = first && findBlock(tr.doc, blockId(first));
    const end = last && findBlock(tr.doc, blockId(last));
    if (start && end && start.pos <= end.pos) {
      const to = end.pos + end.node.nodeSize;
      tr.setSelection(selection.reselect(tr.doc, start.pos, to));
      return;
    }
  }
  if (selection instanceof NodeSelection) {
    const place = placeOf(doc, selection.from);
    const block = place && findBlock(tr.doc, place.id);
    if (block) {
      const pos = block.pos + place.offset;
      if (tr.doc.nodeAt(pos)?.type === selection.node.type) {
        tr.setSelection(NodeSelection.create(tr.doc, pos));
        return;
      }
    }
  }
  if (selection instanceof TextSelection) {
    const anchor = textAt(doc, selection.anchor, tr.doc);
    const head = textAt(doc, selection.head, tr.doc);
    if (anchor !== null && head !== null) {
      tr.setSelection(TextSelection.create(tr.doc, anchor, head));
      return;
    }
  }
  if (selection instanceof CellSelection) {
    const anchor = placeOf(doc, selection.$anchorCell.pos);
    const head = placeOf(doc, selection.$headCell.pos);
    const table = anchor && findBlock(tr.doc, anchor.id);
    const same = table && anchor.block.firstChild?.eq(table.node.child(0));
    if (same && head) {
      tr.setSelection(
        CellSelection.create(
          tr.doc,
          table.pos + anchor.offset,
          table.pos + head.offset,
        ),
      );
      return;
    }
  }
  // Any other selection, such as a cursor beside a divider, is only a position.
  if (selection instanceof GapCursor || selection instanceof AllSelection) {
    const mapped = selection.map(tr.doc, tr.mapping);
    if (mapped.constructor === selection.constructor) {
      tr.setSelection(mapped);
      return;
    }
  }
  const above = endOfTextAbove(doc, selection.from, tr.doc);
  const cursor =
    above !== null
      ? TextSelection.create(tr.doc, above)
      : nearestCursor(tr.doc.resolve(0));
  if (cursor) tr.setSelection(cursor);
}

/** A position as the block it is in, and how far it is from its start. */
function placeOf(doc: Node, pos: number) {
  const $pos = doc.resolve(pos);
  const after = $pos.nodeAfter;
  if (after?.type.name === "betterEditorBlock")
    return { block: after, id: blockId(after), offset: 0 };
  for (let depth = $pos.depth; depth > 0; depth--) {
    const block = $pos.node(depth);
    if (block.type.name === "betterEditorBlock")
      return { block, id: blockId(block), offset: pos - $pos.before(depth) };
  }
  return null;
}

/** Where the same text is in `next`, or as close as the block allows. */
function textAt(doc: Node, pos: number, next: Node) {
  const place = placeOf(doc, pos);
  const found = place && findBlock(next, place.id);
  const body = found?.node.firstChild;
  if (!found || !body) return null;
  if (body.isTextblock)
    return found.pos + 2 + Math.min(place.offset - 2, body.content.size);
  // A table: only the same one has the same place.
  return place.block.firstChild?.eq(body) ? found.pos + place.offset : null;
}

function endOfTextAbove(doc: Node, pos: number, next: Node) {
  const ids: string[] = [];
  doc.nodesBetween(0, pos, (node, start) => {
    if (node.type.name === "betterEditorBlock" && start < pos)
      ids.push(blockId(node));
  });
  for (const id of ids.reverse()) {
    const found = findBlock(next, id);
    const body = found?.node.firstChild;
    if (found && body?.isTextblock) return found.pos + 2 + body.content.size;
  }
  return null;
}

import { Extension } from "@tiptap/core";
import { Fragment, type Node, Slice } from "@tiptap/pm/model";
import {
  Plugin,
  Selection,
  TextSelection,
  type Transaction,
} from "@tiptap/pm/state";
import {
  AddMarkStep,
  dropPoint,
  RemoveMarkStep,
  ReplaceStep,
} from "@tiptap/pm/transform";
import type { EditorView } from "@tiptap/pm/view";
import { pastedSlice } from "../serialization/copied-slice";
import { defaultBody } from "./compile";
import { required } from "./required";
import { BlockSelection } from "./selection";

export type IdFactory = () => string;

const blockIndexes = new WeakMap<
  Node,
  Map<string, { node: Node; pos: number }>
>();

/** ProseMirror documents are immutable: reuse lookups until the document changes. */
export function findBlock(
  doc: Node,
  id: string,
): { node: Node; pos: number } | undefined {
  let index = blockIndexes.get(doc);
  if (!index) {
    const entries = new Map<string, { node: Node; pos: number }>();
    doc.descendants((node, pos) => {
      if (node.type.name === "betterEditorBlock")
        entries.set(node.attrs.id, { node, pos });
    });
    index = entries;
    blockIndexes.set(doc, index);
  }
  return index.get(id);
}

/** @throws If the document has no such block. */
export function blockAt(doc: Node, id: string) {
  const result = findBlock(doc, id);
  if (!result) throw new Error(`Block not found: ${id}`);
  return result;
}

/** Copies get fresh block IDs recursively; authored reference targets stay intact. */
export function copySlice(slice: Slice, createId: IdFactory): Slice {
  const used = new Set<string>();
  slice.content.descendants((node) => {
    if (node.type.name === "betterEditorBlock") used.add(node.attrs.id);
  });
  const freshId = () => {
    const id = createId();
    if (!id || used.has(id))
      throw new Error("ID factory must return fresh nonempty IDs");
    used.add(id);
    return id;
  };
  const copy = (node: Node): Node => {
    const children: Node[] = [];
    node.forEach((child) => {
      children.push(copy(child));
    });
    return node.isText
      ? node
      : node.type.create(
          {
            ...node.attrs,
            ...(node.type.name === "betterEditorBlock"
              ? { id: freshId() }
              : {}),
          },
          children,
          node.marks,
        );
  };
  const children: Node[] = [];
  slice.content.forEach((node) => {
    children.push(copy(node));
  });
  return new Slice(
    Fragment.fromArray(children),
    slice.openStart,
    slice.openEnd,
  );
}

/** Insert a copied slice at drop coordinates, refreshing every nested block ID. */
export function dropCopy(
  view: EditorView,
  event: DragEvent,
  slice: Slice,
  createId: IdFactory,
) {
  const target = view.posAtCoords({
    left: event.clientX,
    top: event.clientY,
  });
  if (!target) return false;
  const copy = copySlice(slice, createId);
  const pos = dropPoint(view.state.doc, target.pos, copy) ?? target.pos;
  const transaction = view.state.tr.replaceRange(pos, pos, copy);
  transaction.setSelection(
    Selection.near(transaction.doc.resolve(transaction.mapping.map(pos, 1))),
  );
  view.dispatch(transaction.setMeta("uiEvent", "drop").scrollIntoView());
  return true;
}

/** Inline leaf edits and mark changes cannot add, remove, or rename block IDs. */
function preservesBlockIdentities(transaction: Transaction) {
  return transaction.steps.every((step, index) => {
    if (step instanceof AddMarkStep || step instanceof RemoveMarkStep)
      return true;
    if (!(step instanceof ReplaceStep)) return false;
    const doc = transaction.docs[index];
    if (!doc) return false;
    const from = doc.resolve(step.from);
    const to = doc.resolve(step.to);
    if (!from.sameParent(to) || !from.parent.isTextblock) return false;
    const leafInline = (fragment: Fragment) => {
      let valid = true;
      fragment.forEach((node) => {
        if (!node.isInline || !node.isLeaf) valid = false;
      });
      return valid;
    };
    return (
      leafInline(step.slice.content) &&
      leafInline(doc.slice(step.from, step.to).content)
    );
  });
}

export function identityPlugin(createId: IdFactory): Plugin {
  const validDocuments = new WeakSet<Node>();
  return new Plugin({
    appendTransaction(transactions, oldState, state) {
      if (!transactions.some((tr) => tr.docChanged)) return null;
      if (
        validDocuments.has(oldState.doc) &&
        transactions.every(preservesBlockIdentities)
      ) {
        validDocuments.add(state.doc);
        return null;
      }
      // ProseMirror permits an empty root; the writing surface still needs a caret.
      if (!state.doc.childCount) {
        const wrapper = state.schema.nodes.betterEditorBlock;
        const paragraph = defaultBody(state.schema);
        if (!wrapper || !paragraph) return null;
        const tr = state.tr.insert(
          0,
          wrapper.createChecked({ id: createId() }, paragraph),
        );
        return tr.setSelection(TextSelection.create(tr.doc, 2));
      }

      const preferred = new Map<string, number>();
      oldState.doc.descendants((node, start) => {
        if (node.type.name !== "betterEditorBlock" || !node.attrs.id) return;
        let pos = start;
        let deleted = false;
        for (const transaction of transactions) {
          const mapped = transaction.mapping.mapResult(pos, 1);
          pos = mapped.pos;
          deleted ||= mapped.deleted;
        }
        if (!deleted) preferred.set(node.attrs.id, pos);
      });
      const occurrences = new Map<string, number[]>();
      state.doc.descendants((node, pos) => {
        if (node.type.name !== "betterEditorBlock") return;
        const items = occurrences.get(node.attrs.id) ?? [];
        items.push(pos);
        occurrences.set(node.attrs.id, items);
      });
      const used = new Set(occurrences.keys());
      const transaction = state.tr;
      for (const [id, positions] of occurrences) {
        const preserve = positions.includes(preferred.get(id) ?? -1)
          ? preferred.get(id)
          : positions[0];
        for (const pos of positions) {
          if (typeof id === "string" && id.length && pos === preserve) continue;
          const next = createId();
          if (!next || used.has(next))
            throw new Error("ID factory must return fresh nonempty IDs");
          used.add(next);
          const node = required(transaction.doc.nodeAt(pos));
          transaction.setNodeMarkup(pos, undefined, {
            ...node.attrs,
            id: next,
          });
        }
      }
      validDocuments.add(transaction.docChanged ? transaction.doc : state.doc);
      return transaction.docChanged ? transaction : null;
    },
    props: {
      handleDOMEvents: {
        dragstart(view, event) {
          if (
            !(event.target instanceof Element) ||
            event.target.closest("a[href]")
          )
            return false;
          const body = event.target.closest("[data-better-editor-body]");
          // A node view can mount another editor, such as an embedded note.
          // Its blocks belong to that editor, not this document.
          if (!body || body.closest(".ProseMirror") !== view.dom) return false;
          const wrapper = body.closest<HTMLElement>("[data-block-id]");
          if (!wrapper?.dataset.blockId) return false;
          const target = blockAt(view.state.doc, wrapper.dataset.blockId);
          if (!target.node.firstChild?.isAtom) return false;
          view.dispatch(
            view.state.tr.setSelection(
              BlockSelection.at(view.state.doc, target.pos),
            ),
          );
          return false;
        },
      },
      handleDrop(view, event, slice, moved) {
        if (moved) return false; // Native move deletes/reinserts the same identities.
        return dropCopy(view, event, slice, createId);
      },
      handlePaste(view, _event, slice) {
        view.dispatch(
          view.state.tr
            .replaceSelection(
              pastedSlice(copySlice(slice, createId), view.state.selection),
            )
            .setMeta("paste", true)
            .scrollIntoView(),
        );
        return true;
      },
    },
  });
}

/** Split keeps the original ID on the left; children follow the right sibling. */
export function splitBlock(
  transaction: Transaction,
  id: string,
  offset: number,
  createId: IdFactory,
): Transaction {
  const { node, pos } = blockAt(transaction.doc, id);
  const body = required(node.firstChild);
  if (!body.isTextblock || offset < 0 || offset > body.content.size)
    throw new Error("Invalid block split");
  const freshId = createId();
  if (!freshId) throw new Error("ID factory must return fresh nonempty IDs");
  transaction.doc.descendants((candidate) => {
    if (
      candidate.type.name === "betterEditorBlock" &&
      candidate.attrs.id === freshId
    )
      throw new Error("ID factory must return fresh nonempty IDs");
  });
  const left = node.type.createChecked(node.attrs, [
    body.copy(body.content.cut(0, offset)),
  ]);
  const right = node.type.createChecked({ id: freshId }, [
    body.copy(body.content.cut(offset)),
    ...(node.childCount === 2 ? [node.child(1)] : []),
  ]);
  transaction.replaceWith(pos, pos + node.nodeSize, [left, right]);
  return transaction.setSelection(
    TextSelection.create(transaction.doc, pos + left.nodeSize + 2),
  );
}

/** Add blocks at the start or end of a block's children. */
export function insertChildren(
  transaction: Transaction,
  id: string,
  content: Fragment,
  at: "start" | "end",
): Transaction {
  const { node, pos } = blockAt(transaction.doc, id);
  const body = node.firstChild;
  const group = transaction.doc.type.schema.nodes.betterEditorChildren;
  if (!body || !group) throw new Error(`Block cannot have children: ${id}`);
  const start = pos + 1 + body.nodeSize;
  if (node.childCount === 1)
    return transaction.insert(start, group.createChecked(null, content));
  return transaction.insert(
    at === "start" ? start + 1 : pos + node.nodeSize - 2,
    content,
  );
}

/** Remove a block, and the group around it if nothing else is in there. */
export function removeBlock(transaction: Transaction, id: string): Transaction {
  const { node, pos } = blockAt(transaction.doc, id);
  const $pos = transaction.doc.resolve(pos);
  return $pos.depth && $pos.parent.childCount === 1
    ? transaction.delete($pos.before(), $pos.after())
    : transaction.delete(pos, pos + node.nodeSize);
}

/**
 * Put the text of the next block at the end of another. The first identity
 * survives, and so do the blocks inside both, in their order.
 */
export function joinBlocks(
  transaction: Transaction,
  id: string,
  nextId: string,
): Transaction {
  const { node, pos } = blockAt(transaction.doc, id);
  const next = blockAt(transaction.doc, nextId);
  const body = required(node.firstChild);
  const { content } = required(next.node.firstChild);
  if (
    next.pos <= pos ||
    !body.isTextblock ||
    !next.node.firstChild?.isTextblock ||
    !body.type.validContent(body.content.append(content))
  )
    throw new Error("Blocks cannot be joined");
  const inside = next.pos < pos + node.nodeSize ? "start" : "end";
  removeBlock(transaction, nextId);
  if (next.node.childCount === 2)
    insertChildren(transaction, id, next.node.child(1).content, inside);
  const end = pos + 2 + body.content.size;
  transaction.insert(end, content);
  return transaction.setSelection(TextSelection.create(transaction.doc, end));
}

export function identityExtension(createId: IdFactory): Extension {
  return Extension.create({
    addProseMirrorPlugins: () => [identityPlugin(createId)],
    name: "better-editor-identity",
  });
}

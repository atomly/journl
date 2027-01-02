import type { Command } from "@tiptap/core";
import { Collaboration, isChangeOrigin } from "@tiptap/extension-collaboration";
import type { ContentMatch, Node, Schema } from "@tiptap/pm/model";
import {
  EditorState,
  Plugin,
  TextSelection,
  type Transaction,
} from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import {
  initProseMirrorDoc,
  prosemirrorToYXmlFragment,
  updateYFragment,
  ySyncPluginKey,
  yUndoPluginKey,
  yXmlFragmentToProseMirrorFragment,
} from "@tiptap/y-tiptap";
import * as Y from "yjs";
import {
  AdapterReadError,
  decodeBlocks,
  encodeBlocks,
} from "../serialization/tiptap";
import {
  type DocumentBlock,
  type DocumentOperation,
  readBlock,
} from "../spec/reader";
import { editTree } from "../spec/tree";
import type { BlockOf, DocumentDefinition, OperationOf } from "../spec/types";
import { blockId } from "./block-id";
import { clearBlockSelection, hasBlockSelection } from "./block-selection";
import { diffDocumentSnapshots } from "./changes";
import { editBlocks, selectedBlocks } from "./commands";
import { compileSchema } from "./compile";
import { findBlock } from "./identity";
import { matchingLetters } from "./matching-letters";
import { readCursor } from "./read-cursor";
import { BlockSelection } from "./selection";
import { STEP, stepOf } from "./undo-step";

// Yjs tags every change with an origin, so listeners can tell who made it.
/** Changes that arrived from elsewhere. They are never sent back. */
const remote = Symbol("remote collaboration update");
/** Changes made in this copy, but not by typing in its editor. Sent and undoable. */
const local = Symbol("local collaboration update");
/** Name of the only shared type in a document. Part of the stored format. */
export const field = "body";
/** Name of the node around each block. It has the ID. Part of the stored format. */
export const BLOCK = "betterEditorBlock";

/** Binary Yjs update. Applying the same one twice is harmless. */
export type CollaborationUpdate = Uint8Array;

/** Read-only preview locks must still let the binding reconcile remote edits. */
export function isCollaborationTransaction(transaction: Transaction) {
  return isChangeOrigin(transaction);
}

/** A change by someone else. Undo and redo also come from Yjs, but are ours. */
function isRemoteChange(transaction: Transaction) {
  return (
    isChangeOrigin(transaction) &&
    !transaction.getMeta(ySyncPluginKey).isUndoRedoOperation
  );
}

/** Each inline leaf, such as a reference, counts as one position. */
const LEAF = "\uFFFC";

/** The block that holds a collapsed text cursor, and the text around it. */
function cursorBlock(state: EditorState) {
  const { selection } = state;
  if (!(selection instanceof TextSelection) || !selection.empty) return;
  const $pos = selection.$head;
  if (!$pos.parent.isTextblock) return;
  for (let depth = $pos.depth; depth > 0; depth--)
    if ($pos.node(depth).type.name === BLOCK) {
      const text = $pos.parent.content;
      return {
        after: text.textBetween($pos.parentOffset, text.size, "", LEAF),
        before: text.textBetween(0, $pos.parentOffset, "", LEAF),
        id: blockId($pos.node(depth)),
      };
    }
}

/** How many letters to compare. Enough to find a place, cheap to search. */
const CONTEXT = 32;
/** Letters on each side that show the cursor is still where it was. */
const NEIGHBORS = 8;

/**
 * Where a cursor belongs in rebuilt text: right after the longest piece of the
 * text that was before it, or else right before the text that was after it.
 */
function cursorOffset(text: string, before: string, after: string) {
  for (let length = Math.min(before.length, CONTEXT); length > 0; length--) {
    const at = text.lastIndexOf(before.slice(-length));
    if (at >= 0) return at + length;
  }
  for (let length = Math.min(after.length, CONTEXT); length > 0; length--) {
    const at = text.indexOf(after.slice(0, length));
    if (at >= 0) return at;
  }
  return text.length;
}

/**
 * A remote update can rebuild the block under the cursor, for example when
 * someone removed it while this writer was typing and the merge kept the typed
 * letters. Yjs then moves the cursor to the next block, or to the wrong place
 * in the new one. Put it back after the letters that were before it, which are
 * usually the writer's own typing.
 *
 * An undo needs no help. Yjs saved the cursor with the step and restores it.
 */
const keepCursorInRebuiltBlock = new Plugin({
  appendTransaction(transactions, before, after) {
    if (!transactions.some((tr) => tr.docChanged && isRemoteChange(tr))) return;
    const was = cursorBlock(before);
    if (!was) return;
    const now = cursorBlock(after);
    // Typing next to the cursor changes one side of it. A rebuild changes both.
    // An empty side, at the start or end of a line, proves nothing.
    if (
      now?.id === was.id &&
      ((was.before !== "" &&
        now.before.slice(-NEIGHBORS) === was.before.slice(-NEIGHBORS)) ||
        (was.after !== "" &&
          now.after.slice(0, NEIGHBORS) === was.after.slice(0, NEIGHBORS)))
    )
      return;
    const block = findBlock(after.doc, was.id);
    if (!block) return; // It is really gone.
    // The block's own text comes first. Nested blocks follow it.
    const text = block.node.firstChild;
    if (!text?.isTextblock) return;
    const offset = cursorOffset(
      text.content.textBetween(0, text.content.size, "", LEAF),
      was.before,
      was.after,
    );
    const at = block.pos + 2 + offset;
    if (at === after.selection.head) return;
    return after.tr.setSelection(TextSelection.create(after.doc, at));
  },
});

/**
 * Yjs remembers the end of the selected blocks as the start of the next one. A
 * block that someone else adds there would be selected too, and the next Delete
 * would remove it. So the selection still starts and ends with blocks that were
 * in it. A block that is added between them belongs to it.
 */
const keepNewBlocksOutOfSelection = new Plugin({
  appendTransaction(transactions, before, after) {
    if (!transactions.some((tr) => tr.docChanged && isRemoteChange(tr))) return;
    const { selection } = before;
    if (!(selection instanceof BlockSelection)) return;
    if (!hasBlockSelection(after)) return;
    const ids = new Set(selectedBlocks(before).map(({ id }) => id));
    const now = selectedBlocks(after);
    const kept = now.filter(({ id }) => ids.has(id));
    const [first, last] = [kept[0], kept.at(-1)];
    if (!first || !last) return clearBlockSelection(after);
    if (first === now[0] && last === now.at(-1)) return;
    const end = last.pos + last.node.nodeSize;
    return after.tr.setSelection(selection.reselect(after.doc, first.pos, end));
  },
});

/** The Tiptap binding to Yjs, adjusted so that one action is one undo step. */
const editorCollaboration = Collaboration.extend({
  addCommands() {
    const { redo, undo } = this.parent?.() ?? {};
    // Yjs changes the shared document before the editor hears of it, so an undo
    // can't be refused later. `can()` still answers, for buttons that wait.
    const whileEditable = (command: typeof undo) => (): Command => (props) =>
      (!props.dispatch || props.editor.isEditable) &&
      Boolean(command?.()(props));
    return { redo: whileEditable(redo), undo: whileEditable(undo) };
  },
  addProseMirrorPlugins() {
    return [
      ...(this.parent?.() ?? []),
      keepCursorInRebuiltBlock,
      keepNewBlocksOutOfSelection,
    ];
  },
  dispatchTransaction({ transaction, next }) {
    const manager = yUndoPluginKey.getState(this.editor.state)?.undoManager;
    if (
      !manager ||
      !transaction.docChanged ||
      transaction.getMeta("addToHistory") === false ||
      isCollaborationTransaction(transaction)
    )
      return next(transaction);
    const { captureTimeout, undoStack } = manager;
    const step = stepOf(transaction);
    const start = step
      ? undoStack.findIndex((item) => item.meta.get(STEP) === step)
      : -1;
    if (start < 0) {
      // Yjs puts what is typed within half a second together.
      const last = undoStack.at(-1);
      if (step || last?.meta.has(STEP)) manager.stopCapturing();
      next(transaction);
      const added = undoStack.at(-1);
      if (step && added !== last) added?.meta.set(STEP, step);
      return;
    }
    // Yjs only adds to the last entry, and only for half a second. A drag takes
    // longer, and someone can type before a link has loaded.
    const later = undoStack.splice(start + 1);
    try {
      manager.captureTimeout = Number.POSITIVE_INFINITY;
      manager.lastChange = Date.now();
      next(transaction);
    } finally {
      manager.captureTimeout = captureTimeout;
      undoStack.push(...later);
    }
  },
});

/** Combine several updates into one that has the same effect. */
export function mergeCollaborationUpdates(
  updates: readonly CollaborationUpdate[],
): CollaborationUpdate {
  return Y.mergeUpdates([...updates]);
}

/** Find the update that leads from an earlier snapshot to a later one. */
export function diffCollaborationSnapshots(
  previous: CollaborationUpdate,
  current: CollaborationUpdate,
): CollaborationUpdate {
  return Y.diffUpdate(current, Y.encodeStateVectorFromUpdate(previous));
}

/** A shared document in memory. */
export type Replica<D extends DocumentDefinition> = TypedReplica<
  BlockOf<D>,
  OperationOf<D>
> & { definition: D };
type TypedReplica<Block, Operation> = Omit<
  ReturnType<typeof createReplica>,
  "blocks" | "edit" | "rebuild"
> & {
  blocks(): Block[];
  edit(operations: readonly Operation[]): CollaborationUpdate | undefined;
  rebuild(run: (blocks: Block[]) => Block[]): void;
};
type Initial<Block> =
  | { blocks: readonly Block[] }
  | { update: CollaborationUpdate };

/**
 * Create a document that several editors can change at the same time.
 *
 * It wraps a Yjs document, which merges concurrent edits without a server
 * deciding on an order. Its updates can be applied to any other copy. Sending
 * and storing them is up to the consumer.
 *
 * Copies only merge if they share a history. Create the first one from blocks
 * exactly once, and every other one from its `snapshot`.
 *
 * @param initial - Blocks for a new document, or the snapshot of an existing one.
 * @throws If the snapshot is damaged or incomplete.
 */
export function openReplica<const D extends DocumentDefinition>(
  initial: { definition: D } & Initial<BlockOf<NoInfer<D>>>,
): Replica<D>;
export function openReplica(
  initial: Initial<unknown> & { definition: DocumentDefinition },
): unknown {
  return createLiveReplica(initial);
}

/** The Yjs state behind each replica, for checks within this module. */
const replicaInternals = new WeakMap<
  object,
  { doc: Y.Doc; fragment: Y.XmlFragment; schema: Schema }
>();

function internalsOf(replica: object) {
  const internals = replicaInternals.get(replica);
  if (!internals) throw new Error("Unknown collaboration replica");
  return internals;
}

/**
 * Validate a remote update away from mounted bindings. The Yjs reader can
 * delete unsupported nodes while reading them, which must never reach peers.
 */
export function createLiveReplica(
  initial: Initial<unknown> & { definition: DocumentDefinition },
) {
  const replica = createReplica(initial);
  let check: ReturnType<typeof createUpdateCheck> | undefined;
  return {
    ...replica,
    applyUpdate(update: CollaborationUpdate) {
      check ??= createUpdateCheck(replica);
      try {
        check.accept(update);
      } catch (cause) {
        // The private copy may now differ. Start a new one next time.
        check.destroy();
        check = undefined;
        throw AdapterReadError.from(update, cause);
      }
      replica.applyUpdate(update);
    },
    destroy() {
      check?.destroy();
      replica.destroy();
    },
  };
}

/**
 * Check updates on a private copy of a replica before the replica sees them.
 *
 * The copy follows every change to the replica, including local typing.
 * An update is applied to the copy first. Only the top-level blocks it
 * touched are read again, so typing costs the size of the block, not the
 * document. Block IDs are tracked per top-level block, which keeps the
 * document-wide rule that an ID appears once.
 */
function createUpdateCheck(replica: ReturnType<typeof createReplica>) {
  const source = internalsOf(replica);
  // Reads the whole document once.
  const copy = createReplica({
    definition: replica.definition,
    update: replica.snapshot(),
  });
  const { doc, fragment, schema } = internalsOf(copy);
  // Repeated updates are no-ops in Yjs, including the ones checked here.
  const follow = (update: CollaborationUpdate) =>
    Y.applyUpdate(doc, update, remote);
  source.doc.on("update", follow);

  /** Top-level blocks changed since the last check, and their IDs before. */
  const changed = new Set<Y.XmlElement>();
  let reordered = false;
  const idsOf = new Map<Y.XmlElement, readonly string[]>();
  const owners = new Map<string, Y.XmlElement>();

  function topLevel(type: Y.AbstractType<unknown>) {
    let current: Y.AbstractType<unknown> | null = type;
    while (current && current.parent !== fragment) current = current.parent;
    return current instanceof Y.XmlElement ? current : undefined;
  }
  const observe = (events: Y.YEvent<Y.AbstractType<unknown>>[]) => {
    for (const event of events) {
      if (event.target === fragment) {
        reordered = true;
        for (const item of event.changes.added)
          if (item.content instanceof Y.ContentType) {
            const added = item.content.type;
            if (added instanceof Y.XmlElement) changed.add(added);
          }
        continue;
      }
      const block = topLevel(event.target);
      if (block) changed.add(block);
      else reordered = true;
    }
  };
  fragment.observeDeep(observe);

  function release(block: Y.XmlElement) {
    for (const id of idsOf.get(block) ?? [])
      if (owners.get(id) === block) owners.delete(id);
    idsOf.delete(block);
  }
  function claim(block: Y.XmlElement, ids: readonly string[]) {
    for (const id of ids) {
      const owner = owners.get(id);
      if (owner && owner !== block) throw new Error("Duplicate block ID");
      owners.set(id, block);
    }
    idsOf.set(block, ids);
  }

  /** Read blocks the way the editor would, refusing any repair. */
  function read(blocks: readonly Y.XmlElement[]) {
    let repaired = false;
    const observeRepair = () => {
      repaired = true;
    };
    doc.on("update", observeRepair);
    try {
      const nodes: Node[] = blocks.map((block) =>
        schema.node(
          block.nodeName,
          block.getAttributes(),
          yXmlFragmentToProseMirrorFragment(block, schema),
        ),
      );
      if (repaired) throw new Error("Invalid shared document");
      return decodeBlocks(schema.topNodeType.create(null, nodes));
    } finally {
      doc.off("update", observeRepair);
    }
  }

  function checkOrder() {
    let match: ContentMatch | null = schema.topNodeType.contentMatch;
    for (const child of fragment.toArray()) {
      const type =
        child instanceof Y.XmlElement
          ? schema.nodes[child.nodeName]
          : undefined;
      match = type ? match.matchType(type) : null;
      if (!match) throw new Error("Invalid document structure");
    }
    if (!match.validEnd) throw new Error("Invalid document structure");
  }

  /** IDs of a block and the blocks nested in it. */
  function idsIn(block: Y.XmlElement) {
    const ids: string[] = [];
    const visit = (element: Y.XmlElement) => {
      const id = element.getAttribute("id");
      if (element.nodeName === BLOCK && id) ids.push(id);
      for (const child of element.toArray())
        if (child instanceof Y.XmlElement) visit(child);
    };
    visit(block);
    return ids;
  }

  function settle() {
    if (reordered) checkOrder();
    const present = [...changed].filter(
      (block) => block.parent === fragment && !block._item?.deleted,
    );
    for (const block of idsOf.keys())
      if (block._item?.deleted || changed.has(block)) release(block);
    if (present.length) read(present);
    for (const block of present) claim(block, idsIn(block));
    changed.clear();
    reordered = false;
  }

  // Creating the copy checked the whole document. Only index its IDs.
  for (const child of fragment.toArray())
    if (child instanceof Y.XmlElement) claim(child, idsIn(child));

  return {
    /** @throws If the replica cannot accept the update. */
    accept(update: CollaborationUpdate) {
      // Local typing since the last check is already in the copy.
      copy.applyUpdate(update);
      settle();
    },
    destroy() {
      source.doc.off("update", follow);
      fragment.unobserveDeep(observe);
      copy.destroy();
    },
  };
}

/**
 * Whether updates only type in, or style, the text of existing blocks.
 *
 * Yjs merges such updates right on its own. This does not read the blocks, so
 * it is much cheaper than comparing them. Text in tables does not count,
 * because it can be in a row that somebody else moved or removed.
 *
 * @param state - The document before the updates.
 * @returns False if the updates do not fit the document.
 */
export function changesOnlyText(
  state: CollaborationUpdate,
  updates: readonly CollaborationUpdate[],
) {
  const doc = new Y.Doc();
  const isBlockText = (type: unknown) =>
    type instanceof Y.XmlText &&
    type.parent?.parent instanceof Y.XmlElement &&
    type.parent.parent.nodeName === BLOCK;
  try {
    const body = doc.getXmlFragment(field);
    Y.applyUpdate(doc, state);
    let onlyText = true;
    doc.on("afterTransaction", ({ changed }: Y.Transaction) => {
      for (const type of changed.keys())
        onlyText &&= Object.is(type, body) || isBlockText(type);
    });
    // The mark of a deletion changes the body and no block. See `markEdit`.
    body.observe(({ changes }) => {
      onlyText &&= !changes.added.size && !changes.deleted.size;
    });
    for (const update of updates) Y.applyUpdate(doc, update);
    return onlyText && !doc.store.pendingStructs && !doc.store.pendingDs;
  } finally {
    doc.destroy();
  }
}

/**
 * How many letters an update deletes in the text of each block.
 *
 * Yjs tells equal letters apart. Text that went to another block and came back
 * reads the same, but its letters are new ones, so this counts them as deleted.
 */
export function deletedLetters(
  state: CollaborationUpdate,
  update: CollaborationUpdate,
) {
  const doc = new Y.Doc();
  const deleted = new Map<string, number>();
  try {
    const body = doc.getXmlFragment(field);
    Y.applyUpdate(doc, state);
    body.observeDeep((events) => {
      for (const { delta, target } of events) {
        const block = target instanceof Y.XmlText && target.parent?.parent;
        if (!(block instanceof Y.XmlElement) || block.nodeName !== BLOCK)
          continue;
        const id = block.getAttribute("id");
        if (id === undefined) continue;
        for (const { delete: letters = 0 } of delta)
          deleted.set(id, (deleted.get(id) ?? 0) + letters);
      }
    });
    Y.applyUpdate(doc, update);
    return deleted;
  } finally {
    doc.destroy();
  }
}

/**
 * Yjs client that writes seeded states. A replica opened from a seed edits as
 * its own random client, so this client never writes anything else.
 */
const SEED_CLIENT = 0x5eed;

/**
 * The shared state of a new document, byte for byte the same for the same
 * blocks.
 *
 * Two processes that seed a document separately, such as a browser and a
 * server, get identical states. Edits typed on either copy then merge into
 * one document, as if both had opened the same snapshot.
 *
 * Seed blocks need IDs that are unique to the document, because block IDs are
 * unique across a store.
 */
export function seedCollaborationState<
  const D extends DocumentDefinition,
>(initial: {
  definition: D;
  blocks: readonly BlockOf<NoInfer<D>>[];
}): CollaborationUpdate;
export function seedCollaborationState(initial: {
  definition: DocumentDefinition;
  blocks: readonly unknown[];
}): CollaborationUpdate {
  const seed = createReplica(initial, SEED_CLIENT);
  try {
    return seed.snapshot();
  } finally {
    seed.destroy();
  }
}

/**
 * Change the text of blocks to what `target` holds, letter by letter.
 *
 * `updateYFragment` replaces everything from the first change to the last one.
 * Two people who each add a word at both ends of a sentence would both retype
 * the sentence, and end up with it twice. After this, it finds the text equal
 * and only updates styles and structure.
 */
function writeLetters(fragment: Y.XmlFragment, target: Node) {
  const bodies = new Map<string, Node>();
  target.descendants((node) => {
    if (node.type.name === BLOCK && node.firstChild)
      bodies.set(blockId(node), node.firstChild);
    return !node.isTextblock;
  });

  function write(element: Y.XmlElement, node: Node) {
    if (element.nodeName !== node.type.name) return;
    // Yjs keeps neighboring text with different styles in one node.
    const children: (string | Node)[] = [];
    node.forEach((child) => {
      const last = children.at(-1);
      if (!child.isText) children.push(child);
      else if (typeof last === "string")
        children[children.length - 1] = last + (child.text ?? "");
      else children.push(child.text ?? "");
    });
    const shared = element.toArray();
    if (shared.length !== children.length) return;
    shared.forEach((child, index) => {
      const next = children[index];
      if (child instanceof Y.XmlText && typeof next === "string")
        writeText(child, next);
      else if (
        child instanceof Y.XmlElement &&
        next &&
        typeof next !== "string"
      )
        write(child, next);
    });
  }

  function visit(parent: Y.XmlFragment) {
    for (const child of parent.toArray()) {
      if (!(child instanceof Y.XmlElement)) continue;
      const id = child.nodeName === BLOCK && child.getAttribute("id");
      const body = id ? bodies.get(id) : undefined;
      const [shared] = body ? child.toArray() : [];
      if (body && shared instanceof Y.XmlElement) write(shared, body);
      visit(child);
    }
  }
  visit(fragment);
}

function writeText(shared: Y.XmlText, text: string) {
  const current = shared
    .toDelta()
    .map(({ insert }: { insert: unknown }) => insert)
    .join("");
  if (current === text) return;
  // Code points, so an emoji is never cut in half.
  const before = Array.from<string>(current);
  const after = Array.from(text);
  let [i, j, at] = [0, 0, 0];
  for (const [nextI, nextJ] of [
    ...matchingLetters(before, after),
    [before.length, after.length] as const,
  ]) {
    const removed = before.slice(i, nextI).join("").length;
    const added = after.slice(j, nextJ).join("");
    if (removed) shared.delete(at, removed);
    if (added) shared.insert(at, added);
    at += added.length + (before[nextI]?.length ?? 0);
    i = nextI + 1;
    j = nextJ + 1;
  }
}

/** Internal merge candidates may be temporarily invalid until rebuilt. */
export function createReplica(
  initial: Initial<unknown> & { definition: DocumentDefinition },
  /** Only for seeded states. Every other replica must keep its random client. */
  clientId?: number,
) {
  const definition = initial.definition;
  const doc = new Y.Doc();
  if (clientId !== undefined) doc.clientID = clientId;
  const fragment = doc.getXmlFragment(field);
  const schema = compileSchema(definition);

  /** Give empty blocks in `root` a text node. Returns whether any needed one. */
  function anchorEmptyText(root: Y.XmlFragment = fragment, origin = remote) {
    let added = false;
    function visit(element: Y.XmlElement) {
      if (element.length === 0 && schema.nodes[element.nodeName]?.isTextblock) {
        // A single shared text identity prevents simultaneous first keystrokes
        // from creating adjacent text nodes that the editor must later merge.
        element.insert(0, [new Y.XmlText()]);
        added = true;
        return;
      }
      for (const child of element.toArray()) {
        if (child instanceof Y.XmlElement) visit(child);
      }
    }
    doc.transact(() => {
      if (root instanceof Y.XmlElement) return visit(root);
      for (const child of root.toArray()) {
        if (child instanceof Y.XmlElement) visit(child);
      }
    }, origin);
    return added;
  }

  // Give new empty cells and paragraphs their text identity before sending
  // them. Otherwise somebody else adds a second one while this side types.
  doc.on("afterTransaction", (transaction) => {
    if (transaction.origin !== ySyncPluginKey) return;
    for (const [node, keys] of transaction.changed) {
      if (node instanceof Y.XmlFragment && keys.has(null))
        anchorEmptyText(node, local);
    }
  });

  /** Reject updates that this document cannot fully represent. */
  const assertComplete = () => {
    if (doc.share.size !== 1) throw new Error("Unexpected collaboration field");
    if (doc.store.pendingStructs || doc.store.pendingDs)
      throw new Error("Collaboration update depends on missing edits");
  };
  try {
    if ("blocks" in initial) {
      prosemirrorToYXmlFragment(encodeBlocks(initial.blocks, schema), fragment);
      anchorEmptyText();
    }
    if ("update" in initial) {
      Y.applyUpdate(doc, initial.update, remote);
      assertComplete();
    }
  } catch (error) {
    doc.destroy();
    throw error;
  }

  /** Read the content, refusing anything the editor would silently change. */
  function blocks(): DocumentBlock[] {
    // Reading deletes nodes that do not fit the schema. Detect that instead.
    let repaired = false;
    const observeRepair = () => {
      repaired = true;
    };
    doc.on("update", observeRepair);
    try {
      const { doc: content } = initProseMirrorDoc(fragment, schema);
      if (repaired) throw new Error("Invalid shared document");
      content.check();
      return decodeBlocks(content);
    } finally {
      doc.off("update", observeRepair);
    }
  }

  if ("update" in initial) {
    try {
      blocks();
    } catch (cause) {
      doc.destroy();
      throw AdapterReadError.from(initial.update, cause);
    }
  }

  /** Keep only the first block with each ID. */
  function removeRepeatedBlocks() {
    const seen = new Set<string>();
    function visit(parent: Y.XmlFragment) {
      for (let index = 0; index < parent.length; ) {
        const child = parent.get(index);
        if (child instanceof Y.XmlElement) {
          const id = child.getAttribute("id");
          if (child.nodeName === BLOCK && id) {
            if (seen.has(id)) {
              parent.delete(index, 1);
              continue;
            }
            seen.add(id);
          }
          visit(child);
        }
        index++;
      }
    }
    doc.transact(() => visit(fragment), local);
  }

  const idOf = (type: Y.XmlElement | Y.XmlText | Y.XmlHook) =>
    Y.createRelativePositionFromTypeIndex(type, 0).type;

  /**
   * Identify the Yjs nodes behind each block.
   *
   * Moving or converting a block replaces its nodes, even though the block keeps
   * its ID. Comparing identities before and after an update reveals that.
   */
  function blockIdentities() {
    const identities = new Map<string, string>();
    function visit(element: Y.XmlElement) {
      const id = element.getAttribute("id");
      if (element.nodeName === BLOCK && id) {
        const body = element.get(0);
        const nodes =
          body instanceof Y.XmlElement
            ? // Inserting a reference can replace the text beside it.
              [body, ...body.toArray().filter((it) => it instanceof Y.XmlText)]
            : [];
        identities.set(id, JSON.stringify([element, ...nodes].map(idOf)));
      }
      for (const child of element.toArray()) {
        if (child instanceof Y.XmlElement) visit(child);
      }
    }
    for (const child of fragment.toArray()) {
      if (child instanceof Y.XmlElement) visit(child);
    }
    return identities;
  }

  /** Identify the Yjs nodes of the cells of a table and their texts, by row. */
  function tableCells(id: string) {
    const [table] = fragment.createTreeWalker(
      (element) =>
        element instanceof Y.XmlElement &&
        element.nodeName === BLOCK &&
        element.getAttribute("id") === id,
    );
    const nodes = (element: unknown) =>
      element instanceof Y.XmlElement
        ? element.toArray().filter((child) => child instanceof Y.XmlElement)
        : [];
    return nodes(nodes(table)[0]).map((row) =>
      nodes(row).map((cell) => ({
        id: JSON.stringify(idOf(cell)),
        textNodes: JSON.stringify(
          [...cell.createTreeWalker((node) => node instanceof Y.XmlText)].map(
            idOf,
          ),
        ),
      })),
    );
  }

  /**
   * Change the document without an editor, for example on a server. If an
   * editor is mounted, it shows the change and can undo it.
   *
   * @returns The update to commit, or undefined if nothing changed.
   * @throws If the result differs from applying the operations to the blocks.
   */
  function edit(operations: readonly DocumentOperation[]) {
    const { doc: before, meta } = initProseMirrorDoc(fragment, schema);
    const expected = editTree(decodeBlocks(before), operations, (value) =>
      readBlock(definition, value),
    );
    const transaction = editBlocks(EditorState.create({ doc: before }).tr, [
      ...operations,
    ]);
    transaction.doc.check();
    const expectedTree = JSON.stringify(
      decodeBlocks(encodeBlocks(expected, schema)),
    );
    if (JSON.stringify(decodeBlocks(transaction.doc)) !== expectedTree)
      throw new Error("Collaborative edit did not match the block operations");
    // The binding's low-level reconciliation keeps the existing Yjs identities.
    let update: CollaborationUpdate | undefined;
    const capture = (bytes: CollaborationUpdate) => {
      update = bytes;
    };
    doc.on("update", capture);
    try {
      doc.transact(() => {
        writeLetters(fragment, transaction.doc);
        updateYFragment(doc, fragment, transaction.doc, meta);
        anchorEmptyText(fragment, local);
      }, local);
    } finally {
      doc.off("update", capture);
    }
    if (JSON.stringify(blocks()) !== expectedTree)
      throw new Error("Shared document did not match the block operations");
    return update;
  }

  /** The editors that show this document. */
  const views = new Set<EditorView>();
  /**
   * Workaround for prosemirror-view 1.46.0: https://code.haverbeke.berlin/prosemirror/prosemirror/issues/1608
   * It writes its own cursor into the page after each change. When others write
   * before the browser has reported a key such as an arrow, that is the old
   * cursor, and the next letter lands on the old line.
   */
  const readCursors = () => {
    for (const view of views) if (!view.composing) readCursor(view);
  };

  const replica = {
    /** Give empty blocks a shared text node. Returns whether anything changed. */
    anchorEmptyText: () => anchorEmptyText(),
    /** @throws If the update is damaged or depends on edits this copy lacks. */
    applyUpdate: (update: CollaborationUpdate) => {
      readCursors();
      Y.applyUpdate(doc, update, remote);
      assertComplete();
    },
    blockIdentities,
    /** @throws If the shared content is not a valid document. */
    blocks,
    definition,
    destroy: () => doc.destroy(),
    edit,
    /** Tiptap extension that shows and edits this document, with its own undo history. */
    extension: editorCollaboration
      .extend({
        addProseMirrorPlugins() {
          const watchView = new Plugin({
            view(view) {
              views.add(view);
              return { destroy: () => views.delete(view) };
            },
          });
          return [...(this.parent?.() ?? []), watchView];
        },
      })
      .configure({
        fragment,
        // Undo must remove the empty text along with its paragraph.
        yUndoOptions: { trackedOrigins: [local] },
      }),
    /**
     * Change the content to the blocks that `run` returns.
     *
     * Use it after merging, which can break a document: a block that two writers
     * moved appears twice, and one that both converted has two bodies. The blocks
     * passed to `run` contain such a block once, or not at all.
     *
     * @throws If the returned blocks are not a valid document.
     */
    rebuild(run: (blocks: DocumentBlock[]) => DocumentBlock[]) {
      removeRepeatedBlocks();
      // This deletes the nodes that do not fit the schema.
      const { doc: readable } = initProseMirrorDoc(fragment, schema);
      const current = decodeBlocks(readable);
      const operations = diffDocumentSnapshots(
        current,
        run(current),
        definition,
      );
      if (operations.length) edit(operations);
    },
    /** The complete document. Pass it to `openReplica` to copy it. */
    snapshot: () => Y.encodeStateAsUpdate(doc),
    /** Compact summary of the edits this copy has. See `updateSince`. */
    stateVector: () => Y.encodeStateVector(doc),
    /** Listen for edits made in this copy. Returns a function that stops listening. */
    subscribeLocal(listener: (update: CollaborationUpdate) => void) {
      const handle = (update: CollaborationUpdate, origin: unknown) => {
        if (origin !== remote) listener(update);
      };
      doc.on("update", handle);
      return () => doc.off("update", handle);
    },
    tableCells,
    /** Everything that a copy with this state vector is missing. */
    updateSince: (vector: CollaborationUpdate) =>
      Y.encodeStateAsUpdate(doc, vector),
  };
  replicaInternals.set(replica, { doc, fragment, schema });
  return replica;
}

import * as Y from "yjs";
import { BLOCK, field } from "./collaboration";

/**
 * What a server does with a write.
 *
 * - `new`: nobody changed the same thing since. It is saved as it is.
 * - `saved`: it is saved already. Its answer got lost, or two tabs sent it.
 * - `behind`: somebody else changed the same thing. Only the tab knows what the
 *   note was like before, so it gets what it is missing, repeats its edit on
 *   that, and sends it again.
 */
export type CheckedWrite = "new" | "saved" | "behind";

type DeleteSet = ReturnType<typeof Y.createDeleteSet>;
/** Letters, blocks and attributes that one client added one after another. */
type Range = { client: number; from: number; to: number };

/** What a tab has: the additions and the deletions that it knows. */
export function snapshotOf(state: Uint8Array) {
  const additions = Y.decodeStateVector(Y.encodeStateVectorFromUpdate(state));
  const deletions = Y.mergeDeleteSets([Y.decodeUpdate(state).ds]);
  return Y.encodeSnapshot(Y.createSnapshot(deletions, additions));
}

/**
 * What a tab is missing.
 *
 * @param known - What the tab has, from `snapshotOf`.
 * @param sent - A write of the tab that is saved now.
 * @returns Undefined if the tab has everything.
 */
export function missingFrom(
  state: Uint8Array,
  known: Uint8Array,
  sent?: Uint8Array,
) {
  const tab = Y.decodeSnapshot(known);
  const additions = new Map(tab.sv);
  const deletions = [tab.ds];
  if (sent) {
    for (const { client, to } of addedBy(sent))
      additions.set(client, Math.max(additions.get(client) ?? 0, to));
    deletions.push(Y.decodeUpdate(sent).ds);
  }
  const has = Y.createSnapshot(Y.mergeDeleteSets(deletions), additions);
  return Y.equalSnapshots(has, Y.decodeSnapshot(snapshotOf(state)))
    ? undefined
    : Y.diffUpdate(state, Y.encodeStateVector(additions));
}

/**
 * Make sure that an edit adds something, so that a server can tell if it has it.
 *
 * An edit that only deletes leaves no trace of its own. If somebody else moved
 * the block meanwhile, the old letters are all deleted, and the edit would look
 * saved. So it gets an empty text that is deleted at once.
 *
 * @param marker - Adds the marks of one open document. Use the same one for all
 *   of its edits, because a note keeps the ID of each marker forever. Without
 *   it, the same edit always gets the same mark, also in two tabs that restore
 *   it.
 */
export function markEdit(update: Uint8Array, marker = markerOf(update)) {
  if (addedBy(update).length) return update;
  const before = Y.encodeStateVector(marker);
  const body = marker.getXmlFragment(field);
  marker.transact(() => {
    body.insert(0, [new Y.XmlText()]);
    body.delete(0);
  });
  return Y.mergeUpdates([update, Y.encodeStateAsUpdate(marker, before)]);
}

function markerOf(update: Uint8Array) {
  const marker = new Y.Doc();
  marker.clientID = update.reduce(
    (hash, byte) => (Math.imul(hash, 31) + byte) >>> 0,
    7,
  );
  return marker;
}

/**
 * Whether a note has an edit. That is only certain if the edit adds something,
 * see `markEdit`.
 */
export function hasEdit(state: Uint8Array, update: Uint8Array) {
  const saved = Y.decodeStateVector(Y.encodeStateVectorFromUpdate(state));
  const added = addedBy(update);
  return added.length > 0 && added.every((range) => !clip(range, saved, "new"));
}

const addedBy = (update: Uint8Array): Range[] =>
  Y.decodeUpdate(update)
    .structs.filter((struct) => !(struct instanceof Y.Skip))
    .map(({ id, length }) => rangeOf(id.client, id.clock, length));

/**
 * Compare a write with what was saved since its tab last read the note.
 *
 * Yjs can join any two edits, but it does not know what they mean. Moving,
 * joining and splitting delete text and add it again elsewhere. So the write is
 * behind if one side deleted or replaced something that the other one changed.
 * That can also be harmless. Then it costs one more request.
 *
 * @param write.known - What the tab has, from `snapshotOf`.
 * @param write.update - The edit, which has to add something. See `markEdit`.
 * @throws If the update is damaged, or builds on edits that are not saved.
 */
export function checkWrite(
  state: Uint8Array,
  write: { known: Uint8Array; update: Uint8Array },
): CheckedWrite {
  const known = Y.decodeSnapshot(write.known);
  const doc = new Y.Doc({ gc: false });
  Y.applyUpdate(doc, state);
  const saved = Y.snapshot(doc);

  const mine = addedBy(write.update);
  if (!mine.length) throw new Error("A write has to add something.");
  if (mine.some((range) => clip(range, saved.sv, "known"))) {
    const isWhole = mine.every((range) => !clip(range, saved.sv, "new"));
    return isWhole ? "saved" : "behind";
  }
  const theirs = [...saved.sv].flatMap(
    ([client, end]) => clip(rangeOf(client, 0, end), known.sv, "new") ?? [],
  );
  const myDeletions = Y.mergeDeleteSets([Y.decodeUpdate(write.update).ds]);
  const deletedByMe = deletionsSince(known, myDeletions);
  const deletedByThem = deletionsSince(known, saved.ds);

  // Yjs joins what one tab adds in a row, also with what was there before. In
  // a transaction it waits with that, so each item here is new as a whole.
  return doc.transact((transaction) => {
    for (const { client, from } of theirs)
      Y.getItemCleanStart(transaction, Y.createID(client, from));
    // Both can have put the same text somewhere else, which would then be twice.
    if (structsIn(doc, deletedByMe).some((struct) => struct.deleted))
      return "behind";
    const added = itemsIn(doc, theirs);
    // What was in a block that they removed went with it.
    const removed = itemsIn(doc, deletedByThem).filter(
      (item) => !isInDeleted(item),
    );
    const theirLiving = added.filter((item) => !item.deleted);

    Y.applyUpdate(doc, write.update);
    if (doc.store.pendingStructs || doc.store.pendingDs)
      throw new Error("The write builds on edits that are not saved.");
    const living = mine.flatMap((range) => without(range, myDeletions));
    const isLost = [...structsIn(doc, living), ...theirLiving].some(
      (struct) => struct.deleted,
    );
    const isBesideDeleted = (items: Y.Item[], deletions: DeleteSet) =>
      items.some(
        ({ origin, parent }) =>
          origin &&
          parent instanceof Y.XmlText &&
          Y.isDeleted(deletions, origin) &&
          !Y.isDeleted(known.ds, origin),
      );
    const isBehind =
      isLost ||
      isBesideDeleted(itemsIn(doc, living), saved.ds) ||
      isBesideDeleted(theirLiving, myDeletions) ||
      changesSameNode(
        { added: itemsIn(doc, mine), removed: itemsIn(doc, deletedByMe) },
        { added, removed },
        known.sv,
      );
    return isBehind ? "behind" : "new";
  });
}

/** What one side did. */
type Changes = { added: Y.Item[]; removed: Y.Item[] };

/** Whether both sides changed something that Yjs only replaces as a whole. */
function changesSameNode(
  mine: Changes,
  theirs: Changes,
  known: ReadonlyMap<number, number>,
) {
  const all = ({ added, removed }: Changes) => [...added, ...removed];
  // I replaced the block that they deleted something in, with that in it.
  if (theirs.removed.some(isInDeleted)) return true;
  const attributes = nodesWithNewAttributes(theirs.added);
  if (nodesWithNewAttributes(mine.added).some((it) => attributes.includes(it)))
    return true;

  // The editor moves a block by giving its ID to the node of another one.
  const renamed = ({ added }: Changes) =>
    added
      .filter(isBlockId)
      .map(({ parent }) => parent)
      .filter((node) => isElement(node, BLOCK) && isKnown(node, known));
  const blocks = (side: Changes) =>
    all(side).map((item) => nodeAround(item, BLOCK));
  const meet = (some: readonly unknown[], others: readonly unknown[]) =>
    some.some((node) => node !== undefined && others.includes(node));
  if (meet(renamed(theirs), blocks(mine))) return true;
  if (meet(renamed(mine), blocks(theirs))) return true;
  // Both brought back a block that somebody removed. It would be there twice.
  if (meet(blockIdsIn(mine.added), blockIdsIn(theirs.added))) return true;

  const tables = new Set(all(mine).map((item) => nodeAround(item, "table")));
  return [...tables].some((table) => {
    const inTable = (items: Y.Item[]) =>
      items.filter((item) => nodeAround(item, "table") === table);
    const typed = inTable(theirs.added);
    const removed = inTable(theirs.removed);
    if (!table || (!typed.length && !removed.length)) return false;
    // A row or column that moves shows as text that goes to other cells. Only
    // people who each typed in one cell can't have done that.
    const people = new Set(typed.map(({ id }) => id.client));
    return (
      removed.length > 0 ||
      !isInOneCell(inTable(all(mine))) ||
      [...people].some(
        (client) =>
          !isInOneCell(typed.filter(({ id }) => id.client === client)),
      )
    );
  });
}

function isInOneCell(items: readonly Y.Item[]) {
  const cells = new Set(
    items.map((item) =>
      item.parent instanceof Y.XmlText
        ? (nodeAround(item, "tableCell") ?? nodeAround(item, "tableHeader"))
        : undefined,
    ),
  );
  return cells.size === 1 && !cells.has(undefined);
}

const isElement = (node: unknown, name: string): node is Y.XmlElement =>
  node instanceof Y.XmlElement && node.nodeName === name;

/** The closest node with this name that an item is in. */
function nodeAround(item: Y.Item, name: string) {
  let node = item.parent;
  while (node instanceof Y.AbstractType) {
    if (isElement(node, name)) return node;
    node = node.parent;
  }
  return undefined;
}

const isBlockId = ({ parent, parentSub }: Y.Item) =>
  parentSub === "id" && isElement(parent, BLOCK);

const blockIdsIn = (items: readonly Y.Item[]) =>
  items.filter(isBlockId).flatMap(({ content }) => content.getContent());

const nodesWithNewAttributes = (items: readonly Y.Item[]) =>
  items
    .filter(({ parentSub }) => parentSub !== null)
    .map(({ parent }) => parent);

const isKnown = (node: Y.XmlElement, known: ReadonlyMap<number, number>) =>
  !!node._item && node._item.id.clock < (known.get(node._item.id.client) ?? 0);

const isInDeleted = ({ parent }: Y.Item) =>
  !(parent instanceof Y.AbstractType) || !!parent._item?.deleted;

const rangeOf = (client: number, clock: number, length: number): Range => ({
  client,
  from: clock,
  to: clock + length,
});

/** The part of a range that a state has, or that is new to it. */
function clip(
  { client, from, to }: Range,
  state: ReadonlyMap<number, number>,
  part: "known" | "new",
): Range | undefined {
  const end = state.get(client) ?? 0;
  const clipped =
    part === "known"
      ? { client, from, to: Math.min(to, end) }
      : { client, from: Math.max(from, end), to };
  return clipped.from < clipped.to ? clipped : undefined;
}

/** Deletions of what the tab has, which it had not deleted yet. */
function deletionsSince(known: Y.Snapshot, deletions: DeleteSet): Range[] {
  return [...Y.mergeDeleteSets([deletions]).clients].flatMap(
    ([client, items]) =>
      items.flatMap(({ clock, len }) => {
        const range = clip(rangeOf(client, clock, len), known.sv, "known");
        return range ? without(range, known.ds) : [];
      }),
  );
}

/** The parts of a range that are not deleted in `deletions`. */
function without({ client, from, to }: Range, deletions: DeleteSet): Range[] {
  const left: Range[] = [];
  let at = from;
  for (const { clock, len } of deletions.clients.get(client) ?? []) {
    if (clock >= to) break;
    if (clock > at) left.push({ client, from: at, to: clock });
    at = Math.max(at, clock + len);
  }
  if (at < to) left.push({ client, from: at, to });
  return left;
}

function structsIn(doc: Y.Doc, ranges: readonly Range[]) {
  const found = new Set<Y.Item | Y.GC>();
  for (const { client, from, to } of ranges) {
    const structs = doc.store.clients.get(client) ?? [];
    if (!structs.length) continue;
    for (const struct of structs.slice(Y.findIndexSS(structs, from))) {
      if (struct.id.clock >= to) break;
      found.add(struct);
    }
  }
  return [...found];
}

/** Without what Yjs forgot because the node around it is gone. */
const itemsIn = (doc: Y.Doc, ranges: readonly Range[]) =>
  structsIn(doc, ranges).filter((struct) => struct instanceof Y.Item);

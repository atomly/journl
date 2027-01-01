import { createReplica } from "../engine/collaboration";
import type {
  BlockData,
  DocumentBlock,
  InlineContent,
  TableContent,
} from "../spec/reader";
import { walkBlocks } from "../spec/tree";
import { movedSources } from "./follow-text";
import { contentKind, mergeBlocks, textsOf } from "./merge-blocks";
import { mergesTable, type TableVersion } from "./merge-tables";

type SharedDocument = ReturnType<typeof createReplica>;
export function ordered(blocks: readonly DocumentBlock[]) {
  const entries: { id: string; parent: string | null; data: BlockData }[] = [];
  walkBlocks(blocks, ({ id, children: _, ...data }, parent) =>
    entries.push({ data, id, parent }),
  );
  return entries;
}
type BlockRows = ReturnType<typeof ordered>;

/**
 * Compare a document with an earlier version of itself.
 *
 * - `touched`: blocks with any change, including one that received a child.
 * - `replaced`: blocks that were removed, moved to another parent, changed type,
 *   or rebuilt as new Yjs nodes. Text typed into the old node would be lost.
 */
function changesSince(
  base: BlockRows,
  baseIdentities: ReadonlyMap<string, string>,
  next: SharedDocument,
  blocks: readonly DocumentBlock[],
) {
  const rows = new Map(ordered(blocks).map((row) => [row.id, row]));
  const identities = next.blockIdentities();
  const touched = new Set<string>();
  const replaced = new Set<string>();
  for (const old of base) {
    const row = rows.get(old.id);
    const changed = JSON.stringify(old.data) !== JSON.stringify(row?.data);
    if (
      !row ||
      old.parent !== row.parent ||
      old.data.type !== row.data.type ||
      baseIdentities.get(old.id) !== identities.get(old.id) ||
      (changed && contentKind(old.data, next.definition) === "none")
    )
      replaced.add(old.id);
    if (changed || replaced.has(old.id)) touched.add(old.id);
  }
  // Moving or removing a block on one side takes along what the other side just
  // put inside it.
  const parents = new Map(base.map((row) => [row.id, row.parent]));
  for (const { id, parent } of rows.values())
    if (parent !== null && parents.get(id) !== parent) touched.add(parent);
  return { replaced, touched };
}

/**
 * Whether the Yjs result still has every block that neither side removed.
 *
 * Yjs merges nodes without knowing the document rules. For example, when both
 * sides nest a first block under the same parent, the parent ends up with two
 * child groups. That is not a valid block, so it is dropped with its children.
 */
function keepsBlocks(
  base: BlockRows,
  saved: readonly DocumentBlock[],
  incoming: readonly DocumentBlock[],
  candidate: SharedDocument,
) {
  const ids = (rows: BlockRows) => new Set(rows.map((row) => row.id));
  let merged: Set<string>;
  try {
    merged = ids(ordered(candidate.blocks()));
  } catch {
    return false;
  }
  const known = ids(base);
  const ours = ids(ordered(saved));
  const theirs = ids(ordered(incoming));
  const isKept = (id: string) =>
    !known.has(id) || (ours.has(id) && theirs.has(id));
  return [...ours, ...theirs].every((id) => merged.has(id) || !isKept(id));
}

function blockOrder(rows: BlockRows) {
  return JSON.stringify(rows.map(({ id, parent }) => [id, parent]));
}

/**
 * Finish a merge in which at least one side changed the block structure.
 *
 * Yjs always produces *a* result, but it can silently drop text typed into a
 * block that the other writer moved, retyped or deleted. This replays each side
 * from their common ancestor. If they touched different blocks and none of them
 * went missing, the Yjs result is right. Otherwise the blocks are merged by
 * `mergeBlocks`, and the candidate is changed to match.
 *
 * @param options.ancestor - Shared state both edits started from, if still available.
 * @param options.current - Saved document before the incoming update.
 * @param options.candidate - Saved document with the update applied. May be changed.
 * @param options.update - The incoming Yjs update.
 * @param options.resumes - Part of `update` that belongs to an earlier write. It
 *   is saved already, unless that write was refused and discarded. Yjs cannot
 *   leave it out then, so the blocks are merged one by one.
 * @returns Whether the merge could be done safely.
 */
export function reconcileConcurrentStructure(options: {
  ancestor: Uint8Array | undefined;
  current: SharedDocument;
  candidate: SharedDocument;
  update: Uint8Array;
  resumes?: Uint8Array;
}): boolean {
  const { ancestor, candidate, current, resumes, update } = options;
  if (!ancestor) return false;
  const definition = current.definition;
  if (candidate.definition !== definition)
    throw new Error("Cannot reconcile distinct definitions");
  const movedFrom = (
    before: readonly DocumentBlock[],
    after: readonly DocumentBlock[],
  ) => movedSources(textsOf(before, definition), textsOf(after, definition));
  const replay = createReplica({ definition, update: ancestor });
  try {
    const original = replay.blocks();
    const originalRows = ordered(original);
    const identities = new Map(replay.blockIdentities());
    const saved = current.blocks();
    if (resumes) replay.applyUpdate(resumes);
    const base = replay.blocks();
    // Others may already have edited a block that this writer added and saved,
    // so those blocks count as known to both sides.
    const resumed = replay.blockIdentities();
    for (const row of ordered(base)) {
      if (identities.has(row.id)) continue;
      originalRows.push(row);
      const identity = resumed.get(row.id);
      if (identity !== undefined) identities.set(row.id, identity);
    }
    const remote = changesSince(originalRows, identities, current, saved);
    // What the writer started from, including its own edits that were saved.
    const start = replay.snapshot();
    const tables = tablesOf(replay, base);
    replay.applyUpdate(update);
    const incoming = replay.blocks();
    const local = changesSince(originalRows, identities, replay, incoming);
    const discarded = resumes !== undefined && !includes(current, resumes);
    const overlaps =
      discarded ||
      [...remote.replaced].some((id) => local.touched.has(id)) ||
      [...local.replaced].some((id) => remote.touched.has(id)) ||
      movedFrom(original, saved).some((id) => local.touched.has(id)) ||
      movedFrom(base, incoming).some((id) => remote.touched.has(id)) ||
      !keepsBlocks(originalRows, saved, incoming, candidate);
    const ours = tablesOf(current, saved);
    const theirs = tablesOf(replay, incoming);
    const result = tables.size
      ? tablesOf(candidate, candidate.blocks())
      : tables;
    for (const [id, table] of tables) {
      // A replaced table is merged below.
      if (discarded || remote.replaced.has(id) || local.replaced.has(id))
        continue;
      const sides = [ours.get(id), theirs.get(id)] as const;
      if (!mergesTable(table, sides, result.get(id))) return false;
    }
    if (!overlaps) return true;

    const typed = typedContent({
      blocks: { incoming, saved },
      docs: { incoming: replay, saved: current },
      local,
      remote,
      start,
    });
    candidate.rebuild((merged) => {
      const mergedData = new Map(
        ordered(merged).map(({ id, data }) => [id, data]),
      );
      return mergeBlocks(
        { base, incoming, saved },
        {
          definition,
          // Yjs merges typing in one block, unless its nodes were replaced.
          mergedText: (id) =>
            identities.has(id) &&
            !(discarded && tables.has(id)) &&
            !remote.replaced.has(id) &&
            !local.replaced.has(id)
              ? mergedData.get(id)
              : undefined,
          typedContent: (id) => typed.get(id),
        },
      ).blocks;
    });
    return true;
  } catch {
    // An update that does not fit its ancestor cannot be proven safe.
    return false;
  } finally {
    replay.destroy();
  }
}

/** Whether a document has everything that an update holds. */
function includes(document: SharedDocument, update: Uint8Array) {
  const { definition } = document;
  const copy = createReplica({ definition, update: document.snapshot() });
  const before = copy.snapshot();
  copy.applyUpdate(update);
  const after = copy.snapshot();
  copy.destroy();
  return before.join() === after.join();
}

type Changes = ReturnType<typeof changesSince>;

const isTable = (content: BlockData["content"]): content is TableContent =>
  typeof content === "object" && !Array.isArray(content);

function tablesOf(document: SharedDocument, blocks: readonly DocumentBlock[]) {
  const tables = new Map<string, TableVersion>();
  for (const { id, data } of ordered(blocks))
    if (isTable(data.content)) {
      const cells = document.tableCells(id);
      tables.set(id, {
        content: data.content,
        ids: cells.map((row) => row.map((cell) => cell.id)),
        textNodes: new Map(
          cells.flat().map((cell) => [cell.id, cell.textNodes]),
        ),
      });
    }
  return tables;
}

const textOf = (data: BlockData | undefined): InlineContent | undefined =>
  typeof data?.content === "string" || Array.isArray(data?.content)
    ? data.content
    : undefined;

/**
 * Content of blocks that one side typed in while the other side moved, retyped,
 * joined or removed them, merged with exactly the letters that were typed.
 *
 * Yjs knows which letters each side typed, but loses them when the other side
 * replaces the block's node. This repeats the replacing side's text change on
 * the original node instead, as a Yjs edit, and merges it with the typing.
 * Tables work the same way, as long as both sides still have one.
 * A removed text becomes an empty node, which leaves only the typed letters.
 * A table that Yjs cannot merge right is left out, and the merge fails.
 */
function typedContent(options: {
  start: Uint8Array;
  blocks: Record<"saved" | "incoming", readonly DocumentBlock[]>;
  docs: Record<"saved" | "incoming", SharedDocument>;
  local: Changes;
  remote: Changes;
}) {
  const { start, blocks, docs, local, remote } = options;
  const rows = (list: readonly DocumentBlock[]) =>
    new Map(ordered(list).map((row) => [row.id, row.data]));
  const savedRows = rows(blocks.saved);
  const incomingRows = rows(blocks.incoming);
  const definition = docs.saved.definition;
  const original = createReplica({ definition, update: start });
  const baseRows = rows(original.blocks());
  original.destroy();

  const typed = new Map<string, InlineContent | TableContent>();
  for (const [id, data] of baseRows) {
    const savedReplaced = remote.replaced.has(id);
    const incomingReplaced = local.replaced.has(id);
    if (savedReplaced === incomingReplaced) continue;
    // The side that kept the node typed in it; the other side replaced it.
    const [typist, typistRows, replacer, touched] = savedReplaced
      ? [docs.incoming, incomingRows, savedRows, local.touched]
      : [docs.saved, savedRows, incomingRows, remote.touched];
    if (!touched.has(id)) continue;
    const replaced = replacer.get(id);
    const kept = typistRows.get(id);
    if (isTable(data.content)) {
      if (!isTable(replaced?.content) || !isTable(kept?.content)) continue;
      const content = mergedTable({
        data,
        id,
        replaced: replaced.content,
        start,
        typist,
      });
      if (content) typed.set(id, content);
      continue;
    }
    if (textOf(data) === undefined || textOf(kept) === undefined) continue;
    const change = createReplica({ definition, update: start });
    const merged = createReplica({ definition, update: typist.snapshot() });
    try {
      const node = change.blockIdentities().get(id);
      const update = change.edit([
        {
          data: {
            ...data,
            content: textOf(replaced) ?? [],
          },
          id,
          type: "update",
        },
      ]);
      // The change replaced the text that the typing is in.
      if (change.blockIdentities().get(id) !== node) continue;
      if (update) merged.applyUpdate(update);
      const result = rows(merged.blocks()).get(id);
      const content = textOf(result);
      if (content !== undefined) typed.set(id, content);
    } catch {
      // The state-based merge in `mergeBlocks` handles this block.
    } finally {
      change.destroy();
      merged.destroy();
    }
  }
  return typed;
}

/** @returns Undefined if Yjs cannot merge the two versions right. */
function mergedTable(options: {
  start: Uint8Array;
  id: string;
  data: BlockData;
  /** What the side that replaced the table made of it. */
  replaced: TableContent;
  typist: SharedDocument;
}) {
  const { data, id, replaced, start, typist } = options;
  const { definition } = typist;
  const change = createReplica({ definition, update: start });
  const merged = createReplica({ definition, update: typist.snapshot() });
  try {
    const versionOf = (document: SharedDocument) =>
      tablesOf(document, document.blocks()).get(id);
    const base = versionOf(change);
    const update = change.edit([
      { data: { ...data, content: replaced }, id, type: "update" },
    ]);
    if (update) merged.applyUpdate(update);
    const result = versionOf(merged);
    if (!base || !result) return;
    const sides = [versionOf(typist), versionOf(change)] as const;
    return mergesTable(base, sides, result) ? result.content : undefined;
  } finally {
    change.destroy();
    merged.destroy();
  }
}

/**
 * Whether an edit moved, removed, retyped, rebuilt or split any existing block.
 * Typing and inserting new blocks do not count, because Yjs merges those. Any
 * change of a table does.
 *
 * @param deletes - Whether the edit also deleted something.
 */
export function changedStructure(
  before: readonly DocumentBlock[],
  identities: ReadonlyMap<string, string>,
  candidate: SharedDocument,
  after: readonly DocumentBlock[],
  deletes: boolean,
) {
  const previousRows = ordered(before);
  const { replaced, touched } = changesSince(
    previousRows,
    identities,
    candidate,
    after,
  );
  // Whether two changes of a table fit together takes a comparison as well.
  const isTouchedTable = ({ data, id }: BlockRows[number]) =>
    isTable(data.content) && touched.has(id);
  if (replaced.size || previousRows.some(isTouchedTable)) return true;
  const previousIds = new Set(previousRows.map((row) => row.id));
  const surviving = ordered(after).filter((row) => previousIds.has(row.id));
  if (blockOrder(previousRows) !== blockOrder(surviving)) return true;
  // Yjs merges a new block. But one with text, in an edit that also deleted
  // some, can hold the end of a block that was split.
  return (
    deletes &&
    ordered(after).some(
      ({ data, id }) => !previousIds.has(id) && !!textOf(data)?.length,
    )
  );
}

import { createReplica, deletedLetters } from "../engine/collaboration";
import { matchingLetters } from "../engine/matching-letters";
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
import { type Atom, atomsOf } from "./merge-text";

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
 *   or rebuilt as new Yjs nodes, or with new letters for the same text. What the
 *   other side types or deletes in the old ones would be lost.
 */
function changesSince(
  base: BlockRows,
  baseIdentities: ReadonlyMap<string, string>,
  next: SharedDocument,
  blocks: readonly DocumentBlock[],
  deleted: ReadonlyMap<string, number>,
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
      isWrittenAnew(old.data, row.data, deleted.get(old.id)) ||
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

/** Whether more letters were deleted than are missing in the text. */
function isWrittenAnew(before: BlockData, after: BlockData, deleted = 0) {
  if (!deleted) return false;
  const atoms = atomsOf(textOf(before));
  const keys = (list: readonly Atom[]) => list.map(({ key }) => key);
  const next = keys(atomsOf(textOf(after)));
  const kept = new Set(matchingLetters(keys(atoms), next).map(([at]) => at));
  const missing = atoms
    .filter(({ node }, at) => !node && !kept.has(at))
    .reduce((count, { key }) => count + key.length, 0);
  return deleted > missing;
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
  // Both brought back a block that somebody removed. It is there twice then.
  if ([...ours].some((id) => theirs.has(id) && !known.has(id))) return false;
  const isKept = (id: string) =>
    !known.has(id) || (ours.has(id) && theirs.has(id));
  return [...ours, ...theirs].every((id) => merged.has(id) || !isKept(id));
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
 * @param options.ancestor - Shared state both edits started from.
 * @param options.current - Saved document before the incoming update.
 * @param options.candidate - Saved document with the update applied. May be changed.
 * @param options.update - The incoming Yjs update.
 * @param options.resumes - Part of `update` that belongs to an earlier write. It
 *   is saved already, unless that write was refused and discarded. Yjs cannot
 *   leave it out then, so the blocks are merged one by one.
 * @returns Whether the merge could be done safely.
 */
export function reconcileConcurrentStructure(options: {
  ancestor: Uint8Array;
  current: SharedDocument;
  candidate: SharedDocument;
  update: Uint8Array;
  resumes?: Uint8Array;
}): boolean {
  const { ancestor, candidate, current, resumes, update } = options;
  const definition = current.definition;
  if (candidate.definition !== definition)
    throw new Error("Cannot reconcile distinct definitions");
  const movedFrom = (
    before: readonly DocumentBlock[],
    after: readonly DocumentBlock[],
  ) => movedSources(textsOf(before, definition), textsOf(after, definition));
  const replay = createReplica({ definition, update: ancestor });
  try {
    const saved = current.blocks();
    // Resumed edits are saved already, so both sides started from them.
    if (resumes) replay.applyUpdate(resumes);
    const base = replay.blocks();
    const baseRows = ordered(base);
    const identities = replay.blockIdentities();
    const start = replay.snapshot();
    const remote = changesSince(
      baseRows,
      identities,
      current,
      saved,
      deletedLetters(start, current.snapshot()),
    );
    const tables = tablesOf(replay, base);
    replay.applyUpdate(update);
    const incoming = replay.blocks();
    const local = changesSince(
      baseRows,
      identities,
      replay,
      incoming,
      deletedLetters(start, update),
    );
    const discarded = resumes !== undefined && !includes(current, resumes);
    const overlaps =
      discarded ||
      [...remote.replaced].some((id) => local.touched.has(id)) ||
      [...local.replaced].some((id) => remote.touched.has(id)) ||
      movedFrom(base, saved).some((id) => local.touched.has(id)) ||
      movedFrom(base, incoming).some((id) => remote.touched.has(id)) ||
      !keepsBlocks(baseRows, saved, incoming, candidate);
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

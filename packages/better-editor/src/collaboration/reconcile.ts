import {
  type BlockData,
  type DocumentBlock,
  documentRows,
  type InlineContent,
  zBlockData,
} from "@acme/document";
import { createCollaborativeDocument } from "../engine/collaboration";
import { mergeBlocks } from "./merge-blocks";

type SharedDocument = ReturnType<typeof createCollaborativeDocument>;
type BlockRows = ReturnType<typeof documentRows>["blocks"];

/**
 * Compare a document with an earlier version of itself.
 *
 * - `touched`: blocks with any change.
 * - `replaced`: blocks that were removed, moved to another parent, changed type,
 *   or rebuilt as new Yjs nodes. Text typed into the old node would be lost.
 *   Tables count as replaced on any change because their cells merge as one unit.
 */
function changesSince(
  base: BlockRows,
  baseIdentities: ReadonlyMap<string, string>,
  next: SharedDocument,
  blocks: readonly DocumentBlock[],
) {
  const rows = new Map(documentRows(blocks).blocks.map((row) => [row.id, row]));
  const identities = next.blockIdentities();
  const touched = new Set<string>();
  const replaced = new Set<string>();
  for (const old of base) {
    const row = rows.get(old.id);
    const changed = JSON.stringify(old.data) !== JSON.stringify(row?.data);
    if (
      !row ||
      old.parent_id !== row.parent_id ||
      old.data.type !== row.data.type ||
      baseIdentities.get(old.id) !== identities.get(old.id) ||
      (old.data.type === "table" && changed)
    )
      replaced.add(old.id);
    if (changed || replaced.has(old.id)) touched.add(old.id);
  }
  return { replaced, touched };
}

function blockOrder(rows: BlockRows) {
  return JSON.stringify(rows.map(({ id, parent_id }) => [id, parent_id]));
}

/**
 * Finish a merge in which at least one side changed the block structure.
 *
 * Yjs always produces *a* result, but it can silently drop text typed into a
 * block that the other writer moved, retyped or deleted. This replays each side
 * from their common ancestor. If they touched different blocks, the Yjs result
 * is right. Otherwise the blocks are merged by `mergeBlocks`, and the candidate
 * is changed to match.
 *
 * @param options.ancestor - Shared state both edits started from, if still available.
 * @param options.current - Saved document before the incoming update.
 * @param options.candidate - Saved document with the update applied. May be changed.
 * @param options.update - The incoming Yjs update.
 * @param options.resumes - Part of `update` that an earlier write already saved.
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
  const replay = createCollaborativeDocument({ update: ancestor });
  try {
    const original = replay.blocks();
    const originalRows = documentRows(original).blocks;
    const identities = replay.blockIdentities();
    const saved = current.blocks();
    const remote = changesSince(originalRows, identities, current, saved);
    if (resumes) replay.applyUpdate(resumes);
    const base = replay.blocks();
    // What the writer started from, including its own edits that were saved.
    const start = replay.snapshot();
    replay.applyUpdate(update);
    const incoming = replay.blocks();
    const local = changesSince(originalRows, identities, replay, incoming);
    const overlaps =
      [...remote.replaced].some((id) => local.touched.has(id)) ||
      [...local.replaced].some((id) => remote.touched.has(id));
    if (!overlaps) return true;

    const typed = typedText({
      blocks: { incoming, saved },
      docs: { incoming: replay, saved: current },
      local,
      remote,
      start,
    });
    candidate.rebuild((merged) => {
      const mergedData = new Map(
        documentRows(merged).blocks.map(({ id, data }) => [id, data]),
      );
      return mergeBlocks(
        { base, incoming, saved },
        {
          // Yjs merges typing in one block, unless its nodes were replaced.
          mergedText: (id) =>
            identities.has(id) &&
            !remote.replaced.has(id) &&
            !local.replaced.has(id)
              ? mergedData.get(id)
              : undefined,
          typedText: (id) => typed.get(id),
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

type Changes = ReturnType<typeof changesSince>;

const textOf = (data: BlockData | undefined): InlineContent | undefined =>
  data && data.type !== "table" ? data.content : undefined;

/**
 * Text of blocks that one side typed in while the other side moved, retyped,
 * joined or removed them, merged with exactly the letters that were typed.
 *
 * Yjs knows which letters each side typed, but loses them when the other side
 * replaces the block's node. This repeats the replacing side's text change on
 * the original node instead, as a Yjs edit, and merges it with the typing.
 * A removed block becomes an empty node, which leaves only the typed letters.
 */
function typedText(options: {
  start: Uint8Array;
  blocks: Record<"saved" | "incoming", readonly DocumentBlock[]>;
  docs: Record<"saved" | "incoming", SharedDocument>;
  local: Changes;
  remote: Changes;
}) {
  const { start, blocks, docs, local, remote } = options;
  const rows = (list: readonly DocumentBlock[]) =>
    new Map(documentRows(list).blocks.map((row) => [row.id, row.data]));
  const savedRows = rows(blocks.saved);
  const incomingRows = rows(blocks.incoming);
  const original = createCollaborativeDocument({ update: start });
  const baseRows = rows(original.blocks());
  original.destroy();

  const typed = new Map<string, InlineContent>();
  for (const [id, data] of baseRows) {
    if (textOf(data) === undefined) continue;
    const savedReplaced = remote.replaced.has(id);
    const incomingReplaced = local.replaced.has(id);
    if (savedReplaced === incomingReplaced) continue;
    // The side that kept the node typed in it; the other side replaced it.
    const [typist, typistRows, replacer, touched] = savedReplaced
      ? [docs.incoming, incomingRows, savedRows, local.touched]
      : [docs.saved, savedRows, incomingRows, remote.touched];
    if (!touched.has(id) || textOf(typistRows.get(id)) === undefined) continue;
    const replaced = replacer.get(id);
    const change = createCollaborativeDocument({ update: start });
    const merged = createCollaborativeDocument({ update: typist.snapshot() });
    try {
      const update = change.edit([
        {
          data: zBlockData.parse({
            ...data,
            content: textOf(replaced) ?? [],
          }),
          id,
          type: "update",
        },
      ]);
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

/**
 * Whether an edit moved, removed, retyped or rebuilt any existing block.
 * Typing and inserting new blocks do not count, because Yjs merges those.
 */
export function changedStructure(
  before: readonly DocumentBlock[],
  identities: ReadonlyMap<string, string>,
  candidate: SharedDocument,
  after: readonly DocumentBlock[],
) {
  const previousRows = documentRows(before).blocks;
  if (changesSince(previousRows, identities, candidate, after).replaced.size)
    return true;
  const previousIds = new Set(previousRows.map((row) => row.id));
  const surviving = documentRows(after).blocks.filter((row) =>
    previousIds.has(row.id),
  );
  return blockOrder(previousRows) !== blockOrder(surviving);
}

import { createCollaborativeDocument } from "@acme/better-editor/engine/collaboration";
import { type DocumentBlock, documentRows } from "@acme/document";
import { type MergeOutcome, mergeBlocks } from "./merge-blocks";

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
 * @param options.writeId - First write of a chain. See `DocumentWrite.resumes`.
 * @param options.resumes - Part of `update` that an earlier write already saved.
 * @returns What the merge did, or undefined if it cannot be done safely.
 */
export function reconcileConcurrentStructure(options: {
  ancestor: Uint8Array | undefined;
  current: SharedDocument;
  candidate: SharedDocument;
  update: Uint8Array;
  writeId: string;
  resumes?: Uint8Array;
}): MergeOutcome | undefined {
  const { ancestor, candidate, current, resumes, update, writeId } = options;
  if (!ancestor) return;
  const replay = createCollaborativeDocument({ update: ancestor });
  try {
    const original = replay.blocks();
    const originalRows = documentRows(original).blocks;
    const identities = replay.blockIdentities();
    const saved = current.blocks();
    const remote = changesSince(originalRows, identities, current, saved);
    if (resumes) replay.applyUpdate(resumes);
    const base = replay.blocks();
    replay.applyUpdate(update);
    const incoming = replay.blocks();
    const local = changesSince(originalRows, identities, replay, incoming);
    const overlaps =
      [...remote.replaced].some((id) => local.touched.has(id)) ||
      [...local.replaced].some((id) => remote.touched.has(id));
    if (!overlaps) return { copied: [], kept: [] };

    const outcome: MergeOutcome = { copied: [], kept: [] };
    candidate.rebuild((merged) => {
      const mergedData = new Map(
        documentRows(merged).blocks.map(({ id, data }) => [id, data]),
      );
      const { blocks, copied, kept } = mergeBlocks(
        { base, incoming, saved },
        {
          // Yjs merges typing in one block, unless its nodes were replaced.
          mergedText: (id) =>
            identities.has(id) &&
            !remote.replaced.has(id) &&
            !local.replaced.has(id)
              ? mergedData.get(id)
              : undefined,
          writeId,
        },
      );
      outcome.copied = copied;
      outcome.kept = kept;
      return blocks;
    });
    return outcome;
  } catch {
    // An update that does not fit its ancestor cannot be proven safe.
    return;
  } finally {
    replay.destroy();
  }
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

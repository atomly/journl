import { createCollaborativeDocument } from "@acme/better-editor/engine/collaboration";
import {
  type DocumentBlock,
  type DocumentOperation,
  documentRows,
} from "@acme/document";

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

/** Whether two versions of a block differ only in their text. */
function sameTextBlock(
  before: BlockRows[number]["data"],
  after: BlockRows[number]["data"],
) {
  if (!("content" in before) || !("content" in after)) return false;
  const { content: _before, ...beforeShape } = before;
  const { content: _after, ...afterShape } = after;
  return (
    JSON.stringify({ ...beforeShape, props: before.props ?? {} }) ===
    JSON.stringify({ ...afterShape, props: after.props ?? {} })
  );
}

/**
 * Keep both edits when one writer only moved blocks and the other only typed.
 *
 * Moving a block can rebuild its Yjs node, so the raw merge may put the typed
 * text in the wrong block. Both source versions are known, so this restores the
 * intended text by block ID.
 *
 * @returns Whether the candidate now holds both edits.
 */
function mergeMoveAndText(
  base: BlockRows,
  moved: BlockRows,
  typed: BlockRows,
  candidate: SharedDocument,
) {
  const originalOrder = blockOrder(base);
  const movedOrder = blockOrder(moved);
  if (movedOrder === originalOrder || blockOrder(typed) !== originalOrder)
    return false;

  const originalData = new Map(base.map(({ id, data }) => [id, data]));
  if (
    moved.length !== base.length ||
    moved.some(
      ({ id, data }) =>
        JSON.stringify(data) !== JSON.stringify(originalData.get(id)),
    )
  )
    return false;

  const merged = documentRows(candidate.blocks()).blocks;
  if (blockOrder(merged) !== movedOrder) return false;
  const typedData = new Map(typed.map(({ id, data }) => [id, data]));
  const repairs: DocumentOperation[] = [];
  for (const { id, data } of merged) {
    const original = originalData.get(id);
    const wanted = typedData.get(id);
    if (!original || !wanted) return false;
    if (
      JSON.stringify(original) !== JSON.stringify(wanted) &&
      !sameTextBlock(original, wanted)
    )
      return false;
    if (JSON.stringify(data) === JSON.stringify(wanted)) continue;
    if (!sameTextBlock(data, wanted)) return false;
    repairs.push({ data: wanted, id, type: "update" });
  }
  if (repairs.length) candidate.edit(repairs);
  return true;
}

/**
 * Check a merge in which at least one side changed the block structure.
 *
 * Yjs always produces *a* result, but it can silently drop text typed into a
 * block that the other writer moved, retyped or deleted. This replays each side
 * from their common ancestor and accepts the merge only if they touched
 * different blocks, or if a move and some typing can be combined.
 *
 * @param ancestor - Shared state both edits started from, if still available.
 * @param current - Saved document before the incoming update.
 * @param candidate - Saved document with the update applied. May be repaired.
 * @param update - The incoming Yjs update.
 * @returns Whether the candidate is safe to save.
 */
export function reconcileConcurrentStructure(
  ancestor: Uint8Array | undefined,
  current: SharedDocument,
  candidate: SharedDocument,
  update: Uint8Array,
): boolean {
  if (!ancestor) return false;
  const replay = createCollaborativeDocument({ update: ancestor });
  try {
    const base = documentRows(replay.blocks()).blocks;
    const identities = replay.blockIdentities();
    const currentBlocks = current.blocks();
    const remote = changesSince(base, identities, current, currentBlocks);
    replay.applyUpdate(update);
    const localBlocks = replay.blocks();
    const local = changesSince(base, identities, replay, localBlocks);
    const overlaps =
      [...remote.replaced].some((id) => local.touched.has(id)) ||
      [...local.replaced].some((id) => remote.touched.has(id));
    if (!overlaps) return true;

    const remoteRows = documentRows(currentBlocks).blocks;
    const localRows = documentRows(localBlocks).blocks;
    return (
      (!remote.replaced.size &&
        mergeMoveAndText(base, localRows, remoteRows, candidate)) ||
      (!local.replaced.size &&
        mergeMoveAndText(base, remoteRows, localRows, candidate))
    );
  } catch {
    // An update that does not fit its ancestor cannot be proven safe.
    return false;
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

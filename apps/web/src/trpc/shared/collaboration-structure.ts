import {
  type DocumentBlock,
  type DocumentOperation,
  documentRows,
} from "@acme/document";
import { TRPCError } from "@trpc/server";

async function load(state: string) {
  const { createCollaborativeDocument } = await import(
    "@acme/better-editor/engine/collaboration"
  );
  return createCollaborativeDocument({ update: Buffer.from(state, "base64") });
}
type SharedDocument = Awaited<ReturnType<typeof load>>;
function changesSince(
  base: ReturnType<typeof documentRows>["blocks"],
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

type BlockRows = ReturnType<typeof documentRows>["blocks"];

function blockOrder(rows: BlockRows) {
  return JSON.stringify(rows.map(({ id, parent_id }) => [id, parent_id]));
}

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
    // A Yjs node reused during the move can receive text intended for a
    // different block. Both source edits prove the intended content by ID.
    if (!sameTextBlock(data, wanted)) return false;
    repairs.push({ data: wanted, id, type: "update" });
  }
  if (repairs.length) candidate.edit(repairs);
  return true;
}

export async function reconcileConcurrentStructure(
  state: string | null | undefined,
  current: SharedDocument,
  currentBlocks: readonly DocumentBlock[],
  candidate: SharedDocument,
  update: Uint8Array,
) {
  const rejected = () =>
    new TRPCError({
      code: "CONFLICT",
      message:
        "A concurrent edit changed the same block. Your draft is still available.",
    });
  if (!state) throw rejected();
  const base = await load(state);
  try {
    const rows = documentRows(base.blocks()).blocks;
    const identities = base.blockIdentities();
    const remote = changesSince(rows, identities, current, currentBlocks);
    base.applyUpdate(update);
    const localBlocks = base.blocks();
    const local = changesSince(rows, identities, base, localBlocks);
    if (
      [...remote.replaced].some((id) => local.touched.has(id)) ||
      [...local.replaced].some((id) => remote.touched.has(id))
    ) {
      const remoteRows = documentRows(currentBlocks).blocks;
      const localRows = documentRows(localBlocks).blocks;
      if (
        (!remote.replaced.size &&
          mergeMoveAndText(rows, localRows, remoteRows, candidate)) ||
        (!local.replaced.size &&
          mergeMoveAndText(rows, remoteRows, localRows, candidate))
      )
        return true;
      throw rejected();
    }
    return false;
  } catch {
    throw rejected();
  } finally {
    base.destroy();
  }
}

export function changedStructure(
  before: readonly DocumentBlock[],
  identities: ReadonlyMap<string, string>,
  candidate: SharedDocument,
  after: readonly DocumentBlock[],
) {
  const previousRows = documentRows(before).blocks;
  const previousIds = new Set(previousRows.map((row) => row.id));
  const survivingRows = documentRows(after).blocks.filter((row) =>
    previousIds.has(row.id),
  );
  return (
    changesSince(previousRows, identities, candidate, after).replaced.size >
      0 ||
    previousRows.length !== survivingRows.length ||
    previousRows.some((row, index) => {
      const current = survivingRows[index];
      return (
        row.id !== current?.id ||
        row.parent_id !== current.parent_id ||
        row.data.type !== current.data.type ||
        (row.data.type === "table" &&
          JSON.stringify(row.data) !== JSON.stringify(current.data))
      );
    })
  );
}

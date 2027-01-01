import { decodeUpdate } from "yjs";
import { createReplica } from "../engine/collaboration";
import { firstBlock } from "../engine/compile";
import { createEditorId } from "../engine/id";
import type { DocumentBlock } from "../spec/reader";
import type { BlockOf, DocumentDefinition } from "../spec/types";
import { changedStructure, reconcileConcurrentStructure } from "./reconcile";

/**
 * Why a write could not be merged. Nothing was changed, so the writer still has
 * its edits.
 *
 * - `invalid`: the update is not a valid change to this document.
 * - `too-old`: the write moved or removed blocks, or typed in blocks that others
 *   moved or removed, and the state it started from is no longer available.
 */
export type MergeFailure = "invalid" | "too-old";

export class WriteMergeError extends Error {
  constructor(readonly reason: MergeFailure) {
    super(`The write could not be merged: ${reason}.`);
    this.name = "WriteMergeError";
  }
}

type MergeOptions = {
  state: Uint8Array;
  update: Uint8Array;
  stale: boolean;
  structureChanged: boolean;
  ancestor: Uint8Array | undefined;
  resumes?: Uint8Array;
};
type Merged<B> = {
  state: Uint8Array;
  before: B[];
  after: B[];
  structural: boolean;
  repaired: boolean;
};
/**
 * Merge one write into the saved state of a document, the way Google Docs
 * does: concurrent edits are combined without asking anyone.
 *
 * Typing merges in Yjs. When one side moved, removed or retyped blocks that the
 * other side changed, both versions are replayed from the state they started
 * from and merged block by block and letter by letter.
 *
 * Storage, locking and revisions are up to the caller.
 *
 * @param options.state - The saved state.
 * @param options.update - The write's Yjs update.
 * @param options.stale - Other writes were saved after the one this write
 *   started from.
 * @param options.structureChanged - One of those writes moved, removed or
 *   retyped blocks.
 * @param options.ancestor - The state this write started from, if it is
 *   available. A write that needs it fails with `too-old` without it.
 * @param options.resumes - The part of `update` that repeats edits that were
 *   already saved, because the writer typed on before seeing the merge.
 * @returns The new state and the blocks before and after the write.
 *   `structural` says whether blocks were moved, removed or retyped.
 *   `repaired` says whether the merge changed more than the update did, so the
 *   writer needs to read the result.
 * @throws {WriteMergeError} If the write cannot be merged.
 */
export function mergeWrite<const D extends DocumentDefinition>(
  options: MergeOptions & { definition: D },
): Merged<BlockOf<D>>;
export function mergeWrite(
  options: MergeOptions & { definition: DocumentDefinition },
): Merged<unknown> {
  const { stale, definition } = options;
  const candidate = createReplica({ definition, update: options.state });
  try {
    const before = candidate.blocks();
    const identities = candidate.blockIdentities();
    let after: DocumentBlock[] | undefined;
    // A change that was undone before the save leaves no block different. What
    // others wrote in the same table still has to be compared with it.
    let writesInTable: boolean;
    let deletes: boolean;
    try {
      deletes = decodeUpdate(options.update).ds.clients.size > 0;
      writesInTable = candidate.applyUpdate(options.update);
      try {
        after = candidate.blocks();
      } catch (error) {
        // Merging with newer edits can produce an invalid document, which is
        // rebuilt below. Otherwise the update itself is at fault.
        if (!stale) throw error;
      }
    } catch {
      throw new WriteMergeError("invalid");
    }

    let structural =
      !after ||
      writesInTable ||
      changedStructure(before, identities, candidate, after, deletes);
    if (stale && (structural || options.structureChanged)) {
      const current = createReplica({ definition, update: options.state });
      try {
        const merged = reconcileConcurrentStructure({
          ancestor: options.ancestor,
          candidate,
          current,
          resumes: options.resumes,
          update: options.update,
        });
        if (!merged) throw new WriteMergeError("too-old");
        after = candidate.blocks();
        structural =
          writesInTable ||
          changedStructure(before, identities, candidate, after, deletes);
      } finally {
        current.destroy();
      }
    }

    const cleared = !after?.length;
    if (cleared)
      // Two writers can each remove what the other left. An editor always
      // needs one block to type in, and every copy must share it.
      candidate.edit([
        {
          afterId: null,
          block: firstBlock(definition, createEditorId()),
          parentId: null,
          type: "insert",
        },
      ]);
    if (!after || cleared) after = candidate.blocks();
    const repaired = candidate.anchorEmptyText() || cleared;
    return {
      after,
      before,
      repaired,
      state: candidate.snapshot(),
      structural,
    };
  } finally {
    candidate.destroy();
  }
}

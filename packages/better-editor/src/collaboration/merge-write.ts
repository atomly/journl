import { createReplica } from "../engine/collaboration";
import { firstBlock } from "../engine/compile";
import { createEditorId } from "../engine/id";
import type { DocumentBlock } from "../spec/reader";
import type { BlockOf, DocumentDefinition } from "../spec/types";
import { reconcileConcurrentStructure } from "./reconcile";

/** The update is damaged, or both sides changed what can't be merged. */
export class WriteMergeError extends Error {
  constructor(options?: ErrorOptions) {
    super("The write could not be merged.", options);
    this.name = "WriteMergeError";
  }
}

type MergeOptions = {
  state: Uint8Array;
  update: Uint8Array;
  ancestor?: Uint8Array;
  resumes?: Uint8Array;
};
type Merged<B> = {
  state: Uint8Array;
  before: B[];
  after: B[];
  repaired: boolean;
};
/**
 * Merge one write into the saved state of a document, the way Google Docs
 * does: concurrent edits are combined without asking anyone.
 *
 * Yjs merges typing. When one side moved, removed or retyped blocks that the
 * other side changed, both versions are replayed from the state they started
 * from and merged block by block and letter by letter.
 *
 * Storage, locking and revisions are up to the caller.
 *
 * @param options.state - The saved state.
 * @param options.update - The write's Yjs update.
 * @param options.ancestor - The state that the write was made on. Leave it out
 *   if nothing was saved since.
 * @param options.resumes - The part of `update` that repeats edits that were
 *   already saved, because the writer typed on before seeing the merge.
 * @returns The new state and the blocks before and after the write.
 *   `repaired` says whether the merge changed more than the update did, so the
 *   writer needs to read the result.
 * @throws {WriteMergeError} If the write cannot be merged. Nothing was changed.
 */
export function mergeWrite<const D extends DocumentDefinition>(
  options: MergeOptions & { definition: D },
): Merged<BlockOf<D>>;
export function mergeWrite(
  options: MergeOptions & { definition: DocumentDefinition },
): Merged<unknown> {
  const { ancestor, definition, resumes, state, update } = options;
  const candidate = createReplica({ definition, update: state });
  try {
    const before = candidate.blocks();
    let after: DocumentBlock[];
    try {
      candidate.applyUpdate(update);
      // Merging with newer edits can produce an invalid document, which is
      // rebuilt below. Otherwise the update itself is at fault.
      after = ancestor ? [] : candidate.blocks();
    } catch (cause) {
      throw new WriteMergeError({ cause });
    }
    if (ancestor) {
      const current = createReplica({ definition, update: state });
      try {
        const options = { ancestor, candidate, current, resumes, update };
        if (!reconcileConcurrentStructure(options)) throw new WriteMergeError();
        after = candidate.blocks();
      } finally {
        current.destroy();
      }
    }

    const cleared = !after.length;
    if (cleared) {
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
      after = candidate.blocks();
    }
    const repaired = candidate.anchorEmptyText() || cleared;
    return { after, before, repaired, state: candidate.snapshot() };
  } finally {
    candidate.destroy();
  }
}

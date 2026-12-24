import {
  changesOnlyText,
  createReplica,
  diffCollaborationSnapshots,
  mergeCollaborationUpdates,
} from "../engine/collaboration";
import type { DocumentDefinition } from "../spec/types";
import { mergeWrite } from "./merge-write";

/**
 * Move unsent edits onto a newer version of their document, with the rules
 * that the server merges with.
 *
 * Each edit builds on the ones before it. The result does too, so the first
 * can be sent as an edit of `onto` alone.
 *
 * @param options.from - The version the edits were typed on.
 * @param options.onto - The version they move to.
 * @param options.saved - Edits before the others, which `onto` already has.
 * @returns The edits, and the document with all of them applied.
 * @throws If an edit is damaged or does not fit `from`.
 */
export function replayEdits({
  definition,
  from,
  onto,
  saved,
  updates,
}: {
  definition: DocumentDefinition;
  from: Uint8Array;
  onto: Uint8Array;
  saved?: Uint8Array;
  updates: readonly Uint8Array[];
}) {
  if (changesOnlyText(from, [onto, ...updates]))
    return { state: mergeCollaborationUpdates([onto, ...updates]), updates };
  let state = onto;
  let earlier = saved;
  const moved = updates.map((edit) => {
    const before = state;
    const update = join(earlier, edit);
    state = mergeWrite({
      ancestor: from,
      definition,
      resumes: earlier,
      stale: true,
      state: before,
      structureChanged: true,
      update,
    }).state;
    earlier = update;
    return diffCollaborationSnapshots(before, state);
  });
  return { state, updates: moved };
}

/**
 * Add an edit from a closed tab to a document, if that shows what the server
 * will make of it.
 *
 * It fails if blocks were moved or removed since the edit was typed. The
 * server then rebuilds blocks. A tab must not do that itself: another tab
 * may restore the same edit, and each would show the other's blocks again.
 *
 * @param options.from - The version the edit was typed on.
 * @param options.resumes - The part of `update` that earlier edits made.
 * @returns The document with the edit, or undefined if it cannot be shown yet.
 */
export function addIfClean({
  definition,
  from,
  resumes,
  state,
  update,
}: {
  definition: DocumentDefinition;
  from: Uint8Array;
  resumes?: Uint8Array;
  state: Uint8Array;
  update: Uint8Array;
}) {
  try {
    const added = join(state, update);
    const copy = createReplica({ definition, update: added });
    const shown = JSON.stringify(copy.blocks());
    copy.destroy();
    const { after } = mergeWrite({
      ancestor: from,
      definition,
      resumes,
      stale: true,
      state,
      structureChanged: true,
      update,
    });
    return shown === JSON.stringify(after) ? added : undefined;
  } catch {
    // Damaged, or it builds on an edit that could not be shown.
    return undefined;
  }
}

export const join = (first: Uint8Array | undefined, second: Uint8Array) =>
  first ? mergeCollaborationUpdates([first, second]) : second;

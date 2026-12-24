import {
  createReplica,
  mergeCollaborationUpdates,
} from "../../src/engine/collaboration";
import type { DocumentDefinition } from "../../src/spec/types";
import { decodeBytes, encodeBytes } from "./protocol";

/**
 * Enough to rebuild recent versions of a note: an older full copy, and every
 * update saved after it. Two columns, so that the large one is written rarely.
 */
export type History = {
  /** Full copy at `revision - recentUpdates.length`. */
  checkpoint: string;
  recentUpdates: string[];
};

/** After twice this many updates, the older half moves into the checkpoint. */
const KEPT_UPDATES = 32;

export function startHistory(state: string): History {
  return { checkpoint: state, recentUpdates: [] };
}

/** The note as it was `behind` revisions ago, or undefined if that is too old. */
export function rebuild(
  { checkpoint, recentUpdates }: History,
  behind: number,
) {
  const count = recentUpdates.length - behind;
  if (count < 0) return;
  return mergeCollaborationUpdates(
    [checkpoint, ...recentUpdates.slice(0, count)].map(decodeBytes),
  );
}

export function addToHistory(
  definition: DocumentDefinition,
  history: History,
  update: Uint8Array,
): History {
  const recentUpdates = [...history.recentUpdates, encodeBytes(update)];
  if (recentUpdates.length <= 2 * KEPT_UPDATES)
    return { ...history, recentUpdates };
  const older = createReplica({
    definition,
    update: mergeCollaborationUpdates(
      [history.checkpoint, ...recentUpdates.slice(0, -KEPT_UPDATES)].map(
        decodeBytes,
      ),
    ),
  });
  const checkpoint = encodeBytes(older.snapshot());
  older.destroy();
  return { checkpoint, recentUpdates: recentUpdates.slice(-KEPT_UPDATES) };
}

import { diffUpdate, encodeStateVectorFromUpdate } from "yjs";
import {
  mergeWrite,
  WriteMergeError,
} from "../../src/collaboration/merge-write";
import { diffCollaborationSnapshots } from "../../src/engine/collaboration";
import type { DocumentDefinition } from "../../src/spec/types";
import { addToHistory, type History, rebuild, startHistory } from "./history";
import {
  type DocumentReceipt,
  type DocumentSnapshot,
  type DocumentTransport,
  type DocumentUpdate,
  type DocumentWrite,
  decodeBytes,
  encodeBytes,
} from "./protocol";

/** What one save writes to the note's row. */
export type StoredDocument = {
  state: string;
  revision: number;
  /** Last revision that moved, removed or retyped a block. */
  structureRevision: number;
  history?: History;
};

/** PostgreSQL limits a notification to 8,000 bytes, with room for its envelope. */
const MAX_LIVE_UPDATE = 7_800;

/**
 * One note on a server, in memory. `history` is the only difference between the
 * two designs. Without it, a late edit that needs an older version of the note is
 * sent back once, and its writer sends that version along.
 */
export function createServer(options: {
  definition: DocumentDefinition;
  snapshot: DocumentSnapshot;
  history: boolean;
  onSave?(stored: StoredDocument): void;
}) {
  const { definition, onSave, snapshot } = options;
  let stored: StoredDocument = {
    revision: snapshot.revision,
    state: snapshot.state,
    structureRevision: snapshot.revision,
    ...(options.history && { history: startHistory(snapshot.state) }),
  };
  const saved = new Set<string>();
  const listeners = new Set<(update: DocumentUpdate) => void>();
  let lock: Promise<unknown> = Promise.resolve();

  const missing = (stateVector: string): DocumentUpdate => ({
    revision: stored.revision,
    update: encodeBytes(
      diffUpdate(decodeBytes(stored.state), decodeBytes(stateVector)),
    ),
  });

  /** The version `write` was typed on, if it is known. */
  function ancestorOf(write: DocumentWrite) {
    if (stored.history) {
      const kept = rebuild(stored.history, stored.revision - write.base);
      if (kept) return kept;
    }
    if (write.baseState === undefined) return;
    const base = decodeBytes(write.baseState);
    // A copy of another note, or of edits that were never saved, is no base.
    const known = encodeStateVectorFromUpdate(decodeBytes(stored.state));
    const [structs] = diffUpdate(base, known);
    if (structs !== 0) throw new Error("The base is not from this note.");
    return base;
  }

  async function save(write: DocumentWrite): Promise<DocumentReceipt> {
    if (saved.has(write.id))
      return { latest: missing(write.stateVector), saved: true };
    const update = decodeBytes(write.update);
    const stale = write.base < stored.revision;
    let merged: Awaited<ReturnType<typeof mergeWrite>>;
    try {
      merged = await mergeWrite({
        ancestor: () => ancestorOf(write),
        definition,
        stale,
        state: decodeBytes(stored.state),
        structureChanged: write.base < stored.structureRevision,
        update,
      });
    } catch (cause) {
      if (cause instanceof WriteMergeError && cause.reason === "too-old")
        return { latest: { revision: stored.revision }, saved: false };
      throw cause;
    }
    const asSent = !stale && !merged.repaired;
    const change = asSent
      ? update
      : diffCollaborationSnapshots(decodeBytes(stored.state), merged.state);
    const revision = stored.revision + 1;
    stored = {
      revision,
      state: encodeBytes(merged.state),
      structureRevision: merged.structural
        ? revision
        : stored.structureRevision,
      ...(stored.history && {
        history: addToHistory(definition, stored.history, change),
      }),
    };
    saved.add(write.id);
    onSave?.(stored);
    const live = encodeBytes(change);
    for (const listener of listeners)
      listener({
        revision,
        ...(live.length <= MAX_LIVE_UPDATE && { update: live }),
      });
    return {
      latest: asSent ? { revision } : missing(write.stateVector),
      saved: true,
    };
  }

  const transport: DocumentTransport = {
    commit(write) {
      const result = lock.then(() => save(write));
      lock = result.catch(() => {});
      return result;
    },
    read: async (_, stateVector) => missing(stateVector),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return { stored: () => stored, transport };
}

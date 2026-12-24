import { diffUpdate, encodeStateVectorFromUpdate } from "yjs";
import {
  createCollaborativeDocument,
  diffCollaborationSnapshots,
} from "../engine/collaboration";
import { createEditorId } from "../engine/id";
import type { BlockOf, DocumentDefinition, OperationOf } from "../spec/types";
import {
  DocumentError,
  type DocumentReceipt,
  type DocumentSnapshot,
  type DocumentUpdate,
  type DocumentWrite,
  decodeBytes,
  encodeBytes,
} from "./document-transport";
import { mergeWrite, WriteMergeError } from "./merge-write";

/** What an application keeps for each document. */
export type StoredDocument = DocumentSnapshot & {
  /** Last revision that moved, removed or retyped a block. Zero at first. */
  structureRevision: number;
};

/** What one write changes. */
export type DocumentChange<D extends DocumentDefinition> = {
  /** Replaces what was stored. */
  stored: StoredDocument;
  /** The change alone, to push to readers who have the revision before it. */
  update: string;
  /** Blocks before and after, for rows, search or links that you keep. */
  before: readonly BlockOf<D>[];
  after: readonly BlockOf<D>[];
};

/** One document inside a transaction. */
export type DocumentTransaction<D extends DocumentDefinition> = {
  load(): Promise<StoredDocument>;
  /** Whether a write with this ID was saved before. */
  hasWrite(writeId: string): Promise<boolean>;
  /** Store the change and the write ID. */
  save(change: DocumentChange<D>, writeId: string): Promise<void>;
};

/**
 * Connects BetterEditor to the place where an application keeps documents.
 *
 * Create one for each request, for the person who makes it. Both functions
 * check access, and throw `DocumentError("missing")` if this person may not
 * edit the document or it does not exist.
 *
 * @example
 * ```ts
 * const adapter: DocumentAdapter<typeof definition> = {
 *   load: (documentId) => readDocument(db, documentId),
 *   transaction: (documentId, run) =>
 *     db.transaction(async (tx) => {
 *       await lockDocument(tx, documentId);
 *       return run({
 *         hasWrite: (writeId) => findWrite(tx, documentId, writeId),
 *         load: () => readDocument(tx, documentId),
 *         save: (change, writeId) => storeChange(tx, change, writeId),
 *       });
 *     }),
 * };
 * ```
 */
export type DocumentAdapter<D extends DocumentDefinition> = {
  /** Read the latest version. It does not need a lock. */
  load(documentId: string): Promise<StoredDocument>;
  /**
   * Lock the document, call `run`, and return its result. Other transactions
   * on the same document have to wait, or one person's edit can replace
   * another's.
   *
   * If `run` throws, undo everything and pass its error on. You can call `run`
   * again, for example after a deadlock. It changes nothing outside `save`.
   */
  transaction<Result>(
    documentId: string,
    run: (transaction: DocumentTransaction<D>) => Promise<Result>,
  ): Promise<Result>;
};

/** A document as an agent read it. */
export type DocumentDraft<D extends DocumentDefinition> = {
  readonly blocks: BlockOf<D>[];
  /**
   * Save operations on `blocks`. They are merged with everything that others
   * saved in the meantime.
   *
   * @param options.id - Repeat it to save the same work only once.
   * @param options.signal - Cancels the save until it is stored.
   */
  save(
    operations: readonly OperationOf<D>[],
    options?: { id?: string; signal?: AbortSignal },
  ): Promise<{ changed: boolean; revision: number }>;
};

export type DocumentServer<D extends DocumentDefinition> = {
  /** The complete saved copy, to show and edit in a browser. */
  load(documentId: string): Promise<DocumentSnapshot>;
  /**
   * What a browser is missing.
   *
   * @param stateVector - What the browser has.
   */
  read(documentId: string, stateVector: string): Promise<DocumentUpdate>;
  /** Merge and save one write from a browser. Safe to repeat. */
  commit(write: DocumentWrite): Promise<DocumentReceipt>;
  /** Read a document to edit it here, for example with an agent. */
  open(documentId: string): Promise<DocumentDraft<D>>;
};

/**
 * Read, merge and save documents on a server.
 *
 * @param options.adapter - Where documents are kept, and who may edit them.
 */
export function createDocumentServer<const D extends DocumentDefinition>({
  adapter,
  definition,
}: {
  definition: D;
  adapter: DocumentAdapter<D>;
}): DocumentServer<D> {
  /** @returns The change, or undefined if merging needs the base of the write. */
  async function merge(
    stored: StoredDocument,
    write: Omit<DocumentWrite, "stateVector">,
  ) {
    if (write.base > stored.revision) throw new DocumentError("refused");
    const state = decodeBytes(stored.state);
    const { base, resumes, update } = refuseDamaged(() => ({
      base: write.baseState ? decodeBytes(write.baseState) : undefined,
      resumes: write.resumes ? decodeBytes(write.resumes) : undefined,
      update: decodeBytes(write.update),
    }));
    if (base && !refuseDamaged(() => includes(state, base)))
      throw new DocumentError("refused");
    const stale = write.base < stored.revision;
    let merged: Awaited<ReturnType<typeof mergeWrite<D>>>;
    try {
      merged = await mergeWrite<D>({
        ancestor: () => base,
        definition,
        resumes,
        stale,
        state,
        structureChanged: write.base < stored.structureRevision,
        update,
      });
    } catch (cause) {
      if (!(cause instanceof WriteMergeError)) throw cause;
      if (cause.reason === "too-old" && !base) return;
      throw new DocumentError("refused", { cause });
    }
    const revision = stored.revision + 1;
    const asSent = !stale && !merged.repaired;
    const change: DocumentChange<D> = {
      after: merged.after,
      before: merged.before,
      stored: {
        documentId: stored.documentId,
        revision,
        state: encodeBytes(merged.state),
        structureRevision: merged.structural
          ? revision
          : stored.structureRevision,
      },
      update: asSent
        ? write.update
        : encodeBytes(diffCollaborationSnapshots(state, merged.state)),
    };
    return { asSent, change };
  }

  function save(
    write: Omit<DocumentWrite, "stateVector">,
    signal?: AbortSignal,
  ) {
    return adapter.transaction(write.documentId, async (transaction) => {
      const stored = await transaction.load();
      if (await transaction.hasWrite(write.id))
        return { asSent: false, saved: true, stored };
      const merged = await merge(stored, write);
      if (!merged) return { asSent: false, saved: false, stored };
      await transaction.save(merged.change, write.id);
      // Throwing here undoes it.
      signal?.throwIfAborted();
      return {
        asSent: merged.asSent,
        saved: true,
        stored: merged.change.stored,
      };
    });
  }

  return {
    async commit(write) {
      const { asSent, saved, stored } = await save(write);
      const { documentId, revision } = stored;
      return {
        latest:
          asSent || !saved
            ? { documentId, revision }
            : missingFrom(stored, write.stateVector),
        saved,
      };
    },
    async load(documentId) {
      const { revision, state } = await adapter.load(documentId);
      return { documentId, revision, state };
    },
    async open(documentId) {
      const { revision, state } = await adapter.load(documentId);
      // The document that is edited must stay as the agent read it.
      const openCopy = () =>
        createCollaborativeDocument({ definition, update: decodeBytes(state) });
      const copy = openCopy();
      const blocks = copy.blocks();
      copy.destroy();
      return {
        blocks,
        async save(operations, { id = createEditorId(), signal } = {}) {
          const draft = openCopy();
          let update: Uint8Array | undefined;
          try {
            update = draft.edit(operations);
          } finally {
            draft.destroy();
          }
          if (!update) return { changed: false, revision };
          const { stored } = await save(
            {
              base: revision,
              baseState: state,
              documentId,
              id,
              update: encodeBytes(update),
            },
            signal,
          );
          return { changed: true, revision: stored.revision };
        },
      };
    },
    async read(documentId, stateVector) {
      return missingFrom(await adapter.load(documentId), stateVector);
    },
  };
}

function missingFrom(
  { documentId, revision, state }: StoredDocument,
  stateVector: string,
): DocumentUpdate {
  const saved = decodeBytes(state);
  const update = refuseDamaged(() =>
    diffUpdate(saved, decodeBytes(stateVector)),
  );
  return { documentId, revision, update: encodeBytes(update) };
}

/** Whether `state` has every change in `part`. */
function includes(state: Uint8Array, part: Uint8Array) {
  const [writers] = diffUpdate(part, encodeStateVectorFromUpdate(state));
  return writers === 0;
}

/** Run a step that throws only if what the writer or reader sent is damaged. */
function refuseDamaged<Result>(read: () => Result) {
  try {
    return read();
  } catch (cause) {
    throw new DocumentError("refused", { cause });
  }
}

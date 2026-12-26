import { diffUpdate, encodeStateVectorFromUpdate } from "yjs";
import type {
  CurrentEvent,
  DocumentEvent,
} from "../collaboration/document-event";
import { createDocumentSnapshot } from "../collaboration/document-snapshot";
import {
  DocumentError,
  type DocumentReceipt,
  type DocumentSnapshot,
  type DocumentUpdate,
  type DocumentWrite,
  decodeBytes,
  encodeBytes,
} from "../collaboration/document-transport";
import { firstBlockId } from "../collaboration/first-block-id";
import { mergeWrite, WriteMergeError } from "../collaboration/merge-write";
import { documentVersion } from "../collaboration/wire";
import {
  diffCollaborationSnapshots,
  openReplica,
} from "../engine/collaboration";
import { createEditorId } from "../engine/id";
import type { BlockOf, DocumentDefinition, OperationOf } from "../spec/types";
import { createEventHub } from "./event-hub";
import { createHandlers, type Handlers } from "./handlers";
import { writeAnnouncements, writeSaved } from "./signals";

/** What an application keeps for each document. */
export type StoredDocument = DocumentSnapshot & {
  /** Last revision that moved, removed or retyped a block. Zero at first. */
  structureRevision: number;
};

/** What one write changes, for rows, search or links that you keep. */
export type DocumentChange<D extends DocumentDefinition> = {
  /** The blocks as they were stored. Empty before the first write. */
  before: readonly BlockOf<D>[];
  after: readonly BlockOf<D>[];
};

/** One locked document. */
export type DocumentTransaction<D extends DocumentDefinition, Tx> = {
  /** Your database transaction. It is passed on to `notifications.publish`. */
  tx: Tx;
  /** @returns Undefined if the document was never opened. */
  load(): Promise<StoredDocument | undefined>;
  /**
   * What the document held before it was opened for the first time, if you keep
   * its blocks in another way too.
   *
   * @returns Undefined if it has no blocks.
   * @throws `DocumentError("refused")` if they can't be read. It is not opened
   *   as an empty document then.
   */
  loadBlocks?(): Promise<readonly BlockOf<D>[] | undefined>;
  /** Whether a write or a rename with this ID was saved before. */
  hasWrite(writeId: string): Promise<boolean>;
  /** Remember the ID, so that `hasWrite` finds it. */
  addWrite(writeId: string): Promise<void>;
  /**
   * Replace what is stored.
   *
   * @param change - What a write changed. Absent when the document is opened
   *   for the first time.
   */
  save(stored: StoredDocument, change?: DocumentChange<D>): Promise<void>;
};

/** @returns The latest revision of each document that the account may see. */
export type DocumentRevisions = (
  documentIds: readonly string[],
  account: string,
) => Promise<readonly { documentId: string; revision: number }[]>;

/**
 * Where an application keeps documents, and who may edit them.
 *
 * Every function gets the account that asks. `load` and `transaction` throw
 * `DocumentError("missing")` if it may not edit the document, or if there is no
 * such document. The two look the same on purpose.
 *
 * @example
 * ```ts
 * const storage: DocumentStorage<typeof definition, Transaction> = {
 *   load: (documentId, account) => readDocument(db, documentId, account),
 *   revisions: (documentIds, account) => readRevisions(documentIds, account),
 *   transaction: (documentId, account, run) =>
 *     db.transaction(async (tx) => {
 *       await lockDocument(tx, documentId, account);
 *       return run({
 *         addWrite: (writeId) => addWrite(tx, documentId, writeId),
 *         hasWrite: (writeId) => findWrite(tx, documentId, writeId),
 *         load: () => readDocument(tx, documentId, account),
 *         save: (stored, change) => store(tx, stored, change),
 *         tx,
 *       });
 *     }),
 * };
 * ```
 */
export type DocumentStorage<D extends DocumentDefinition, Tx = unknown> = {
  /**
   * Read the latest version. It does not need a lock.
   *
   * @returns Undefined if the document exists and was never opened.
   */
  load(
    documentId: string,
    account: string,
  ): Promise<StoredDocument | undefined>;
  revisions: DocumentRevisions;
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
    account: string,
    run: (transaction: DocumentTransaction<D, Tx>) => Promise<Result>,
  ): Promise<Result>;
};

/**
 * Tell every browser that shows one of these documents about an event of your
 * own.
 *
 * @param tx - The transaction that makes the change. Nothing is sent if it
 *   fails.
 */
export type Announce<Tx> = (
  event: Pick<DocumentEvent, "type">,
  documentIds: readonly string[],
  tx: Tx,
) => Promise<void>;

/**
 * The saved copy of a document. A damaged one has blocks that can't be read.
 * They are unchanged.
 */
export type SavedDocument =
  | DocumentSnapshot
  | { documentId: string; damaged: true };

/** Tells every process of the server what happened to a document. */
export type DocumentNotifications<Tx = unknown> = {
  /** Send a message to all processes, once `tx` is committed. */
  publish(message: string, tx: Tx): Promise<void>;
  /**
   * Receive the messages of all processes, also this one.
   *
   * @param lost - Call it when the connection ends. Messages may be missed
   *   from then on. Browsers then reconnect, and `subscribe` is called again.
   * @returns A promise that resolves once messages are being delivered.
   */
  subscribe(
    receive: (message: string) => void,
    lost: () => void,
  ): Promise<void>;
  /** The longest message. Browsers read an edit that does not fit. */
  maxBytes?: number;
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

/** The documents that one account may edit. */
export type AccountDocuments<D extends DocumentDefinition> = {
  /** The complete saved copy, to show and edit in a browser. */
  load(documentId: string): Promise<SavedDocument>;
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

export type DocumentServer<D extends DocumentDefinition, Tx> = {
  /**
   * The documents of one account. Every call checks its access.
   *
   * @example
   * ```ts
   * const draft = await documents.for(user.id).open(documentId);
   * await draft.save([{ id, type: "remove" }]);
   * ```
   */
  for(account: string): AccountDocuments<D>;
  /**
   * Request handlers for `createDocumentClient`. They are plain functions from
   * `Request` to `Response`, so they fit any framework that uses those.
   *
   * @param options.authorize - Who is asking. Return the ID of the account, or
   *   undefined if nobody is signed in. The stream asks again before it sends
   *   anything, so do not answer from a cache.
   * @example
   * ```ts
   * // app/api/documents/[action]/route.ts
   * export const { GET, POST } = documents.handlers({
   *   authorize: async (request) => (await getSession(request))?.user.id,
   * });
   * ```
   */
  handlers(options: {
    authorize(request: Request): Promise<string | undefined>;
  }): Handlers;
  announce: Announce<Tx>;
  /**
   * Changes when a browser that is open already can no longer edit. Compare it
   * if such a browser starts work in another way, for example an agent.
   */
  readonly version: string;
};

/**
 * Read, merge, save and follow documents on a server. Create one for the whole
 * application.
 *
 * @param options.storage - Where documents are kept, and who may edit them.
 * @param options.events - Events of your own that have a current value.
 * @example
 * ```ts
 * export const documents = createDocumentServer({
 *   definition,
 *   notifications,
 *   storage,
 * });
 * ```
 */
export function createDocumentServer<
  const D extends DocumentDefinition,
  Tx = unknown,
>({
  definition,
  events = [],
  notifications,
  storage,
}: {
  definition: D;
  events?: readonly CurrentEvent[];
  notifications: DocumentNotifications<Tx>;
  storage: DocumentStorage<D, Tx>;
}): DocumentServer<D, Tx> {
  const version = documentVersion(definition);
  const follow = createEventHub(notifications.subscribe);

  const announce: Announce<Tx> = async ({ type }, documentIds, tx) => {
    const messages = writeAnnouncements(
      { documentIds: [...documentIds], type },
      notifications.maxBytes,
    );
    for (const message of messages) await notifications.publish(message, tx);
  };

  /** @returns The change, or undefined if merging needs the base of the write. */
  function merge(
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
    let merged: ReturnType<typeof mergeWrite<D>>;
    try {
      merged = mergeWrite<D>({
        ancestor: base,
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
    return {
      asSent,
      change: {
        after: merged.after,
        before: merged.before,
      } satisfies DocumentChange<D>,
      stored: {
        documentId: stored.documentId,
        revision,
        state: encodeBytes(merged.state),
        structureRevision: merged.structural
          ? revision
          : stored.structureRevision,
      } satisfies StoredDocument,
      /** The change alone, for readers who have the revision before it. */
      update: asSent
        ? write.update
        : encodeBytes(diffCollaborationSnapshots(state, merged.state)),
    };
  }

  /** Whether the document has only the paragraph that it starts with. */
  const isUnwritten = (
    { documentId, revision }: StoredDocument,
    blocks: readonly { id: string }[],
  ) =>
    revision === 0 &&
    blocks.length === 1 &&
    blocks[0]?.id === firstBlockId(documentId);

  /** Open a document for the first time, if nobody did. */
  async function loadOrCreate(
    documentId: string,
    transaction: DocumentTransaction<D, Tx>,
  ) {
    const existing = await transaction.load();
    if (existing) return existing;
    const blocks = await transaction.loadBlocks?.();
    const stored = {
      ...createDocumentSnapshot({ blocks, definition, documentId }),
      structureRevision: 0,
    };
    await transaction.save(stored);
    return stored;
  }

  const load = async (documentId: string, account: string) =>
    (await storage.load(documentId, account)) ??
    storage.transaction(documentId, account, (transaction) =>
      loadOrCreate(documentId, transaction),
    );

  function save(
    account: string,
    write: Omit<DocumentWrite, "stateVector">,
    signal?: AbortSignal,
  ) {
    const { documentId } = write;
    return storage.transaction(documentId, account, async (transaction) => {
      const stored = await loadOrCreate(documentId, transaction);
      if (await transaction.hasWrite(write.id))
        return { asSent: false, saved: true, stored };
      const merged = merge(stored, write);
      if (!merged) return { asSent: false, saved: false, stored };
      // A new document starts with a paragraph that nobody wrote. It is not
      // stored anywhere else before the first write.
      const isNew =
        isUnwritten(stored, merged.change.before) &&
        !(await transaction.loadBlocks?.());
      await transaction.save(merged.stored, {
        ...merged.change,
        ...(isNew ? { before: [] } : {}),
      });
      await transaction.addWrite(write.id);
      await notifications.publish(
        writeSaved(
          {
            documentId,
            revision: merged.stored.revision,
            update: merged.update,
          },
          notifications.maxBytes,
        ),
        transaction.tx,
      );
      // Throwing here undoes it.
      signal?.throwIfAborted();
      return {
        asSent: merged.asSent,
        saved: true,
        stored: merged.stored,
      };
    });
  }

  const documentsOf = (account: string): AccountDocuments<D> => ({
    async commit(write) {
      const { asSent, saved, stored } = await save(account, write);
      return {
        latest:
          asSent || !saved
            ? { revision: stored.revision }
            : missingFrom(stored, write.stateVector),
        saved,
      };
    },
    async load(documentId) {
      try {
        const { revision, state } = await load(documentId, account);
        return { documentId, revision, state };
      } catch (error) {
        if (!(error instanceof DocumentError) || error.reason !== "refused")
          throw error;
        return { damaged: true, documentId };
      }
    },
    async open(documentId) {
      const { revision, state } = await load(documentId, account);
      // The document that is edited must stay as the agent read it.
      const openCopy = () =>
        openReplica({ definition, update: decodeBytes(state) });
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
            account,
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
      return missingFrom(await load(documentId, account), stateVector);
    },
  });

  return {
    announce,
    for: documentsOf,
    handlers: ({ authorize }) =>
      createHandlers({
        authorize,
        documentsOf,
        events,
        follow,
        revisions: storage.revisions,
        version,
      }),
    version,
  };
}

function missingFrom(
  { revision, state }: StoredDocument,
  stateVector: string,
): DocumentUpdate {
  const saved = decodeBytes(state);
  const update = refuseDamaged(() =>
    diffUpdate(saved, decodeBytes(stateVector)),
  );
  return { revision, update: encodeBytes(update) };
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

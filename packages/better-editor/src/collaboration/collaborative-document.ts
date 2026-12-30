import type { DocumentBlock, DocumentOperation } from "../spec/reader";
import type { BlockOf, DocumentDefinition, OperationOf } from "../spec/types";
import {
  DocumentError,
  type DocumentSnapshot,
  type DocumentTransport,
} from "./document-transport";
import type { EditStorage } from "./edit-storage";
import { findLive, setLive, share, takeLeft } from "./live-document";

export type CollaborativeDocumentOptions<D extends DocumentDefinition> = {
  definition: D;
  /** The saved copy to start from. Send it with the rest of the page. */
  snapshot: DocumentSnapshot;
  transport: DocumentTransport;
  /** Keeps unsent edits on the device. Without it, they are lost on reload. */
  storage?: EditStorage;
};

/** One document that can be edited at once, and saves itself. */
export type CollaborativeDocument<D extends DocumentDefinition> = {
  readonly id: string;
  readonly definition: D;
  blocks(): BlockOf<D>[];
  /**
   * Apply all operations or none.
   *
   * @returns Whether anything changed.
   * @throws If the edits of this document were discarded.
   */
  edit(operations: readonly OperationOf<D>[]): boolean;
  /**
   * Send edits as they are made, and follow other writers.
   *
   * @returns A function that stops following. Edits are still sent.
   */
  sync(): () => void;
  /**
   * Resolves when every edit made so far is saved.
   *
   * @throws NotSavedError - If that fails. The edits stay queued.
   */
  saveNow(): Promise<void>;
};

export type SaveState = {
  /** Whether any edit is not saved yet. */
  unsaved: boolean;
  /** One that stopped a document comes before one that is tried again. */
  error?: SaveError;
};

export type SaveError = {
  /**
   * - `unreachable`: a request failed. It is tried again.
   * - `outdated`, `refused`, `missing`: see `DocumentError`. This document
   *   stopped saving.
   */
  kind: DocumentError["reason"] | "unreachable";
  documentId: string;
  /** The document with the unsaved edits, for example to copy their text. */
  blocks(): DocumentBlock[];
  /** Delete the unsaved edits. Open the document again to go on. */
  discard(): Promise<void>;
};

/** What was typed is not saved. `cause` has the failure itself. */
export class NotSavedError extends Error {
  constructor(
    readonly kind: SaveError["kind"],
    options?: ErrorOptions,
  ) {
    super(`The edits are not saved: ${kind}.`, options);
    this.name = "NotSavedError";
  }
}

/**
 * Edit one saved document together with others.
 *
 * It can be edited at once and stays editable without a connection. Edits are
 * sent in batches, tried again after a failure, and merged with what others
 * saved. Documents with the same ID and `storage` share their edits.
 *
 * Creating one does nothing yet, so it is safe while rendering. Show it with
 * `createCollaborativeEditor`, or call `sync` to follow it without an editor.
 */
export function createCollaborativeDocument<const D extends DocumentDefinition>(
  options: CollaborativeDocumentOptions<D>,
): CollaborativeDocument<D>;
export function createCollaborativeDocument(
  options: CollaborativeDocumentOptions<DocumentDefinition>,
): unknown {
  let opened: ReturnType<typeof findLive> | undefined;
  const live = () => {
    opened ??= findLive(options);
    return opened;
  };
  const document = {
    blocks: () => live().doc.blocks(),
    definition: options.definition,
    edit: (operations: readonly DocumentOperation[]) => live().edit(operations),
    id: options.snapshot.documentId,
    async saveNow() {
      const opened = live();
      try {
        await opened.flush();
      } catch (cause) {
        const kind =
          cause instanceof DocumentError ? cause.reason : "unreachable";
        throw new NotSavedError(kind, { cause });
      }
    },
    sync: () => live().sync(),
  };
  setLive(document, live);
  return document;
}

/** Whether everything that uses `storage` is saved. */
export const saveStateOf = (storage: EditStorage): SaveState =>
  share(storage).state;

/** @returns A function that stops listening. */
export function onSaveState(storage: EditStorage, listener: () => void) {
  const { listeners } = share(storage);
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/**
 * Send what closed tabs left, even if nobody opens those documents again. A
 * tab that is still closing is waited for. Failures are tried again and show in
 * the save state.
 *
 * @returns A function that stops waiting for other tabs.
 */
export function sendUnsentEdits<const D extends DocumentDefinition>({
  storage,
  ...options
}: Omit<CollaborativeDocumentOptions<D>, "snapshot"> & {
  storage: EditStorage;
}) {
  async function send() {
    for (const left of (await takeLeft(storage, share(storage))).values()) {
      const snapshot = left.at(-1)?.edits.at(-1)?.snapshot;
      if (!snapshot) continue;
      const document = createCollaborativeDocument({
        ...options,
        snapshot,
        storage,
      });
      const stop = document.sync();
      // One at a time, so a long list does not hold up the page.
      await document.saveNow().catch(() => {});
      stop();
    }
  }
  void send();
  return storage.onTabClosed(() => void send());
}

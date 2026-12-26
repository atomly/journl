import type { DocumentSnapshot } from "../collaboration/document-transport";
import { DocumentError } from "../collaboration/document-transport";
import {
  createDocumentServer,
  type DocumentChange,
  type StoredDocument,
} from "../server/document-server";
import { isSaved, readSignal } from "../server/signals";
import type { DocumentDefinition } from "../spec/types";

type Saved<D extends DocumentDefinition> = {
  stored: StoredDocument;
  change?: DocumentChange<D>;
};
/** What a transaction changes, once it is done. */
type Staged<D extends DocumentDefinition> = {
  ids: string[];
  messages: string[];
  save?: Saved<D>;
};

/** A document server in memory. A transaction waits for the one before it. */
export function createMemoryDocuments<const D extends DocumentDefinition>(
  definition: D,
  ...snapshots: DocumentSnapshot[]
) {
  const kept = new Map<string, StoredDocument>(
    snapshots.map((snapshot) => [
      snapshot.documentId,
      { ...snapshot, structureRevision: snapshot.revision },
    ]),
  );
  const writes = new Set<string>();
  const receivers = new Set<(message: string) => void>();
  /** Every saved write, with what readers of the revision before it need. */
  const changes: (DocumentChange<D> & {
    stored: StoredDocument;
    update?: string;
  })[] = [];
  let last: Promise<unknown> = Promise.resolve();

  const load = async (documentId: string) => {
    const stored = kept.get(documentId);
    if (!stored) throw new DocumentError("missing");
    return stored;
  };
  const server = createDocumentServer<D, Staged<D>>({
    definition,
    notifications: {
      publish: async (message, { messages }) => void messages.push(message),
      subscribe: async (receive) => void receivers.add(receive),
    },
    storage: {
      load,
      revisions: async (documentIds) =>
        documentIds.flatMap((documentId) => kept.get(documentId) ?? []),
      transaction(documentId, _account, run) {
        const result = last.then(async () => {
          const tx: Staged<D> = { ids: [], messages: [] };
          const value = await run({
            addWrite: async (writeId) => void tx.ids.push(writeId),
            hasWrite: async (writeId) => writes.has(`${documentId}:${writeId}`),
            load: () => load(documentId),
            save: async (stored, change) => {
              tx.save = { change, stored };
            },
            tx,
          });
          // Nothing is stored if `run` throws.
          for (const id of tx.ids) writes.add(`${documentId}:${id}`);
          if (tx.save) {
            const { change, stored } = tx.save;
            kept.set(documentId, stored);
            const saved = tx.messages
              .flatMap((message) => readSignal(message) ?? [])
              .find(isSaved);
            if (change)
              changes.push({ ...change, stored, update: saved?.update });
          }
          for (const message of tx.messages)
            for (const receive of receivers) receive(message);
          return value;
        });
        last = result.catch(() => {});
        return result;
      },
    },
  });
  const ada = server.for("ada");
  /** What one person may do. Here every document can be read. */
  const documents = {
    ...ada,
    async load(documentId: string): Promise<DocumentSnapshot> {
      const saved = await ada.load(documentId);
      if ("damaged" in saved) throw new Error("The document is damaged");
      return saved;
    },
  };
  return { changes, documents, load, server };
}

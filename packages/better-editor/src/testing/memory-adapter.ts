import type {
  DocumentAdapter,
  DocumentChange,
  StoredDocument,
} from "../collaboration/document-server";
import {
  DocumentError,
  type DocumentSnapshot,
} from "../collaboration/document-transport";
import type { DocumentDefinition } from "../spec/types";

/** Documents in memory. A transaction waits for the one before it. */
export function createMemoryAdapter<const D extends DocumentDefinition>(
  ...snapshots: DocumentSnapshot[]
) {
  const documents = new Map<string, StoredDocument>(
    snapshots.map((snapshot) => [
      snapshot.documentId,
      { ...snapshot, structureRevision: snapshot.revision },
    ]),
  );
  const writes = new Set<string>();
  const changes: DocumentChange<D>[] = [];
  let last: Promise<unknown> = Promise.resolve();
  const load = async (documentId: string) => {
    const stored = documents.get(documentId);
    if (!stored) throw new DocumentError("missing");
    return stored;
  };
  const adapter: DocumentAdapter<D> = {
    load,
    transaction(documentId, run) {
      const result = last.then(async () => {
        const staged: { change: DocumentChange<D>; writeId: string }[] = [];
        const value = await run({
          hasWrite: async (writeId) => writes.has(`${documentId}:${writeId}`),
          load: () => load(documentId),
          async save(change, writeId) {
            staged.push({ change, writeId });
          },
        });
        // Nothing is stored if `run` throws.
        for (const { change, writeId } of staged) {
          documents.set(documentId, change.stored);
          writes.add(`${documentId}:${writeId}`);
          changes.push(change);
        }
        return value;
      });
      last = result.catch(() => {});
      return result;
    },
  };
  return { adapter, changes };
}

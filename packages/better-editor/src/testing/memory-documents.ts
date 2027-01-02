import type {
  DocumentSnapshot,
  DocumentWrite,
} from "../collaboration/document-transport";
import type { EditorValue } from "../editor-value";
import { type Broker, createEditorServer } from "../server";
import { requests } from "../server/editor-server";
import type { BlockOf, DocumentDefinition } from "../spec/types";

type Change<D extends DocumentDefinition> = {
  value: EditorValue;
  blocks: BlockOf<D>[];
  previousBlocks: BlockOf<D>[];
};

/** Documents in memory. A save waits for the one before it. */
export function createMemoryDocuments<const D extends DocumentDefinition>(
  {
    afterMerge,
    broker,
    definition,
  }: {
    /** Runs before the app stores what `merge` returned. */
    afterMerge?(): void;
    broker?: Broker;
    definition: D;
  },
  ...snapshots: DocumentSnapshot[]
) {
  const values = new Map<string, EditorValue | null>(
    snapshots.map(({ documentId, revision, state }) => [
      documentId,
      { revision, state },
    ]),
  );
  /** Everything that was stored, without what was there already. */
  const changes: Change<D>[] = [];
  let last: Promise<unknown> = Promise.resolve();
  const server = createEditorServer<D, undefined>({
    broker,
    definition,
    handlers: {
      authorize: async (id) => values.has(id),
      load: async (id) => values.get(id) ?? null,
      save(id, merge) {
        const result = last.then(() => {
          const current = values.get(id);
          if (current === undefined) return;
          const change = merge(current);
          afterMerge?.();
          values.set(id, change.value);
          if (change.value !== current) changes.push(change);
        });
        last = result.catch(() => {});
        return result;
      },
    },
  });
  const { commit, read } = server[requests];
  return {
    changes,
    /** What one tab can do. Here it can have every document. */
    documents: {
      commit: ({ documentId, ...write }: DocumentWrite) =>
        commit(documentId, undefined, write),
      async load(documentId: string): Promise<DocumentSnapshot> {
        const value = values.get(documentId);
        if (!value) throw new Error(`Nothing is stored for ${documentId}`);
        return { documentId, ...value };
      },
      open: (documentId: string) => server.open(documentId, undefined),
      read: (documentId: string, known: string) =>
        read(documentId, undefined, known),
    },
    server,
    values,
  };
}

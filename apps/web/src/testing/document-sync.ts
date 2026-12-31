import { createCollaborativeDocument } from "@acme/better-editor/collaboration/collaborative-document";
import type {
  DocumentError,
  DocumentSnapshot,
} from "@acme/better-editor/collaboration/document-transport";
import type { EditStorage } from "@acme/better-editor/collaboration/edit-storage";
import { journlDocument } from "@acme/document/definition";
import { emptyDocument, emptyParagraphId } from "@acme/document/empty-document";
import type { DocumentSync } from "~/components/editor/document-sync";

/**
 * Documents without a server or a device.
 *
 * @param options.kept - How many documents have edits on the device.
 */
export function createTestDocumentSync({ kept = 0 } = {}) {
  let failure: DocumentError | undefined;
  const storage: EditStorage = {
    clear: async () => {},
    count: async () => kept,
    onClear: () => () => {},
    onTabClosed: () => () => {},
    put: async () => {},
    remove: async () => {},
    take: async () => [],
  };
  const sync: DocumentSync = {
    follow: () => () => {},
    onSaved: () => () => {},
    storage,
    transport: {
      async commit({ base, documentId }) {
        if (failure) throw failure;
        return { latest: { revision: base + 1 }, saved: true };
      },
      read: async (documentId) => ({ documentId, revision: 0 }),
    },
  };
  return {
    /** Answer every save with this. */
    failWith(error: DocumentError | undefined) {
      failure = error;
    },
    sync,
    /** Type in an empty document. It is saved by `flush`. */
    type(documentId: string, content: string) {
      const snapshot: DocumentSnapshot = emptyDocument(documentId);
      const document = createCollaborativeDocument({
        definition: journlDocument,
        snapshot,
        storage,
        transport: sync.transport,
      });
      document.edit([
        {
          data: { content, type: "paragraph" },
          id: emptyParagraphId(documentId),
          type: "update",
        },
      ]);
      return document;
    },
  };
}

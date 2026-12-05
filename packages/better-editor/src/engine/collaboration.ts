import {
  applyDocumentOperations,
  type DocumentBlock,
  type DocumentOperation,
  documentRows,
} from "@acme/document";
import { Collaboration } from "@tiptap/extension-collaboration";
import { EditorState } from "@tiptap/pm/state";
import {
  initProseMirrorDoc,
  prosemirrorToYXmlFragment,
  updateYFragment,
} from "@tiptap/y-tiptap";
import * as Y from "yjs";
import {
  documentSchema,
  fromTiptapDocument,
  toTiptapDocument,
} from "../serialization/tiptap";
import { editBlocks } from "./commands";

const remote = Symbol("remote collaboration update");
const field = "body";

export type CollaborationUpdate = Uint8Array;

export function mergeCollaborationUpdates(
  updates: readonly CollaborationUpdate[],
): CollaborationUpdate {
  return Y.mergeUpdates([...updates]);
}

/** Owns the shared editor state. The consumer owns transport and persistence. */
export function createCollaborativeDocument(
  initial?:
    | { blocks: readonly DocumentBlock[] }
    | { update: CollaborationUpdate },
) {
  const doc = new Y.Doc();
  const fragment = doc.getXmlFragment(field);
  const schema = documentSchema();

  const assertComplete = () => {
    if (doc.share.size !== 1) throw new Error("Unexpected collaboration field");
    if (doc.store.pendingStructs || doc.store.pendingDs)
      throw new Error("Collaboration update depends on missing edits");
  };
  try {
    if (initial && "blocks" in initial)
      prosemirrorToYXmlFragment(
        toTiptapDocument(initial.blocks, schema),
        fragment,
      );
    if (initial && "update" in initial) {
      Y.applyUpdate(doc, initial.update, remote);
      assertComplete();
    }
  } catch (error) {
    doc.destroy();
    throw error;
  }

  function blocks() {
    let repaired = false;
    const observeRepair = () => {
      repaired = true;
    };
    doc.on("update", observeRepair);
    try {
      const { doc: content } = initProseMirrorDoc(fragment, schema);
      if (repaired) throw new Error("Invalid shared document");
      content.check();
      const result = fromTiptapDocument(content);
      documentRows(result);
      return result;
    } finally {
      doc.off("update", observeRepair);
    }
  }

  return {
    applyUpdate: (update: CollaborationUpdate) => {
      Y.applyUpdate(doc, update, remote);
      assertComplete();
    },
    blocks,
    destroy: () => doc.destroy(),
    /** Apply block operations to an isolated document before the caller commits it. */
    edit(operations: readonly DocumentOperation[]) {
      const { doc: before, meta } = initProseMirrorDoc(fragment, schema);
      const expected = applyDocumentOperations(
        fromTiptapDocument(before),
        operations,
      );
      const transaction = editBlocks(EditorState.create({ doc: before }).tr, [
        ...operations,
      ]);
      transaction.doc.check();
      const expectedRows = JSON.stringify(
        documentRows(fromTiptapDocument(toTiptapDocument(expected, schema))),
      );
      if (
        JSON.stringify(documentRows(fromTiptapDocument(transaction.doc))) !==
        expectedRows
      )
        throw new Error(
          "Collaborative edit did not match the block operations",
        );
      // The binding's low-level reconciliation keeps the existing Yjs identities.
      // This API is version-pinned and covered by the collaboration tests.
      let update: CollaborationUpdate | undefined;
      const capture = (bytes: CollaborationUpdate) => {
        update = bytes;
      };
      doc.on("update", capture);
      try {
        doc.transact(() =>
          updateYFragment(doc, fragment, transaction.doc, meta),
        );
      } finally {
        doc.off("update", capture);
      }
      if (JSON.stringify(documentRows(blocks())) !== expectedRows)
        throw new Error("Shared document did not match the block operations");
      return update;
    },
    extension: Collaboration.configure({ fragment }),
    snapshot: () => Y.encodeStateAsUpdate(doc),
    stateVector: () => Y.encodeStateVector(doc),
    subscribeLocal(listener: (update: CollaborationUpdate) => void) {
      const handle = (update: CollaborationUpdate, origin: unknown) => {
        if (origin !== remote) listener(update);
      };
      doc.on("update", handle);
      return () => doc.off("update", handle);
    },
    updateSince: (vector: CollaborationUpdate) =>
      Y.encodeStateAsUpdate(doc, vector),
  };
}

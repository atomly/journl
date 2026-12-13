import {
  applyDocumentOperations,
  type DocumentBlock,
  type DocumentOperation,
  documentRows,
} from "@acme/document";
import { Collaboration, isChangeOrigin } from "@tiptap/extension-collaboration";
import { EditorState, type Transaction } from "@tiptap/pm/state";
import {
  initProseMirrorDoc,
  prosemirrorToYXmlFragment,
  updateYFragment,
  ySyncPluginKey,
  yUndoPluginKey,
} from "@tiptap/y-tiptap";
import * as Y from "yjs";
import {
  documentSchema,
  fromTiptapDocument,
  toTiptapDocument,
} from "../serialization/tiptap";
import { editBlocks } from "./commands";
import { CLOSE_HISTORY_META, TABLE_EXTENSION_META } from "./metadata";

const remote = Symbol("remote collaboration update");
const localAnchors = Symbol("local empty text anchors");
const field = "body";

export type CollaborationUpdate = Uint8Array;

/** Read-only preview locks must still let the binding reconcile remote edits. */
export function isCollaborationTransaction(transaction: Transaction) {
  return isChangeOrigin(transaction);
}

/** Keep a discrete editor command separate from adjacent typing in Yjs history. */
export function separateCollaborationUndo(state: EditorState) {
  yUndoPluginKey.getState(state)?.undoManager.stopCapturing();
}

const editorCollaboration = Collaboration.extend({
  dispatchTransaction({ transaction, next }) {
    const manager = yUndoPluginKey.getState(this.editor.state)?.undoManager;
    if (!manager) return next(transaction);
    if (transaction.getMeta(CLOSE_HISTORY_META)) manager.stopCapturing();
    if (transaction.getMeta(TABLE_EXTENSION_META) === undefined)
      return next(transaction);

    // Yjs groups edits by wall-clock time. A single drag can span several
    // seconds. Only extend the capture window while dispatching its steps.
    const timeout = manager.captureTimeout;
    try {
      manager.captureTimeout = Number.POSITIVE_INFINITY;
      next(transaction);
    } finally {
      manager.captureTimeout = timeout;
    }
  },
});

export function mergeCollaborationUpdates(
  updates: readonly CollaborationUpdate[],
): CollaborationUpdate {
  return Y.mergeUpdates([...updates]);
}

export function diffCollaborationSnapshots(
  previous: CollaborationUpdate,
  current: CollaborationUpdate,
): CollaborationUpdate {
  return Y.diffUpdate(current, Y.encodeStateVectorFromUpdate(previous));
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

  function anchorEmptyText(root: Y.XmlFragment = fragment, origin = remote) {
    let added = false;
    function visit(element: Y.XmlElement) {
      if (element.length === 0 && schema.nodes[element.nodeName]?.isTextblock) {
        // A single shared text identity prevents simultaneous first keystrokes
        // from creating adjacent text nodes that the editor must later merge.
        element.insert(0, [new Y.XmlText()]);
        added = true;
        return;
      }
      for (const child of element.toArray()) {
        if (child instanceof Y.XmlElement) visit(child);
      }
    }
    doc.transact(() => {
      if (root instanceof Y.XmlElement) return visit(root);
      for (const child of root.toArray()) {
        if (child instanceof Y.XmlElement) visit(child);
      }
    }, origin);
    return added;
  }

  // Give new empty cells and paragraphs their text identity before sending
  // them. A server-generated anchor would redraw the writer's selection.
  doc.on("afterTransaction", (transaction) => {
    if (transaction.origin !== ySyncPluginKey) return;
    for (const [node, keys] of transaction.changed) {
      if (node instanceof Y.XmlFragment && keys.has(null))
        anchorEmptyText(node, localAnchors);
    }
  });

  const assertComplete = () => {
    if (doc.share.size !== 1) throw new Error("Unexpected collaboration field");
    if (doc.store.pendingStructs || doc.store.pendingDs)
      throw new Error("Collaboration update depends on missing edits");
  };
  try {
    if (initial && "blocks" in initial) {
      prosemirrorToYXmlFragment(
        toTiptapDocument(initial.blocks, schema),
        fragment,
      );
      anchorEmptyText();
    }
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

  function blockIdentities() {
    const identities = new Map<string, string>();
    function visit(element: Y.XmlElement) {
      const id = element.getAttribute("id");
      if (element.nodeName === "betterEditorBlock" && id) {
        const body = element.get(0);
        const wrapperId = Y.createRelativePositionFromTypeIndex(
          element,
          0,
        ).type;
        const bodyId =
          body instanceof Y.XmlElement
            ? Y.createRelativePositionFromTypeIndex(body, 0).type
            : null;
        identities.set(id, JSON.stringify([wrapperId, bodyId]));
      }
      for (const child of element.toArray()) {
        if (child instanceof Y.XmlElement) visit(child);
      }
    }
    for (const child of fragment.toArray()) {
      if (child instanceof Y.XmlElement) visit(child);
    }
    return identities;
  }

  return {
    anchorEmptyText: () => anchorEmptyText(),
    applyUpdate: (update: CollaborationUpdate) => {
      Y.applyUpdate(doc, update, remote);
      assertComplete();
    },
    blockIdentities,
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
    extension: editorCollaboration.configure({
      fragment,
      // Undo must remove the empty text along with its paragraph.
      yUndoOptions: { trackedOrigins: [localAnchors] },
    }),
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

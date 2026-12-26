import {
  type DocumentChange,
  DocumentError,
  type DocumentStorage,
  type StoredDocument,
} from "@acme/better-editor/server";
import { and, eq } from "@acme/db";
import { db } from "@acme/db/client";
import {
  BlockEdge,
  BlockNode,
  Document,
  DocumentCollaboration,
  DocumentCommit,
} from "@acme/db/schema";
import { DocumentReadError, documentBlocks } from "@acme/document";
import type { journlDocument } from "@acme/document/definition";
import { after } from "next/server";
import { lockExploreOwner } from "~/explore/refresh";
import { saveBlocks } from "~/model/blocks";
import type { TRPCContext } from "~/trpc/trpc";
import {
  dispatchDocumentEmbedding,
  queueDocumentEmbedding,
} from "~/workflows/document-embedding-outbox";
import { editableDocuments } from "./access";
import { documentSaveTransactions } from "./save-transactions";

type Database = TRPCContext["db"];

/** Where Journl keeps documents, and what it derives from them. */
export const documentStorage: DocumentStorage<typeof journlDocument, Database> =
  {
    load: (documentId, userId) => readStored(db, documentId, userId),
    revisions: (documentIds, userId) =>
      db
        .select({
          documentId: Document.id,
          revision: DocumentCollaboration.revision,
        })
        .from(DocumentCollaboration)
        .innerJoin(Document, eq(Document.id, DocumentCollaboration.document_id))
        .where(editableDocuments(documentIds, userId)),
    async transaction(documentId, userId, run) {
      let embed = false;
      const result = await db.transaction(async (tx) => {
        const document = await lockDocument(tx, documentId, userId);
        embed = false;
        return run({
          addWrite: async (id) =>
            void (await tx
              .insert(DocumentCommit)
              .values({ document_id: documentId, id })),
          hasWrite: async (writeId) =>
            (await tx.$count(
              DocumentCommit,
              and(
                eq(DocumentCommit.document_id, documentId),
                eq(DocumentCommit.id, writeId),
              ),
            )) > 0,
          load: () => readStored(tx, documentId, userId),
          loadBlocks: () => readBlocks(tx, documentId),
          async save(stored, change) {
            await saveState(tx, stored);
            if (change) embed = await saveChange(tx, document, change);
          },
          tx,
        });
      });
      if (embed) after(() => dispatchDocumentEmbedding(documentId));
      return result;
    },
  };

/**
 * Lock a document for writing after checking access.
 *
 * Explore is the graph view of a workspace's notes. It reads all of its
 * documents at once when it publishes a snapshot, and holds one lock per
 * workspace while doing so. Every writer takes that lock first and the document second.
 * Using the same order everywhere prevents deadlocks.
 */
async function lockDocument(tx: Database, documentId: string, userId: string) {
  const access = editableDocuments([documentId], userId);
  const [found] = await tx
    .select({ home: Document.workspace_id })
    .from(Document)
    .where(access);
  if (!found) throw new DocumentError("missing");
  await lockExploreOwner(tx, found.home);
  const [document] = await tx
    .select()
    .from(Document)
    .where(access)
    .for("update");
  if (!document) throw new DocumentError("missing");
  // The browser sends the edit again, and then locks the right workspace.
  if (document.workspace_id !== found.home)
    throw new Error("The document moved to another workspace. Try again.");
  return document;
}

/** @returns Undefined if nobody opened the document in the editor yet. */
async function readStored(
  tx: Database,
  documentId: string,
  userId: string,
): Promise<StoredDocument | undefined> {
  const [found] = await tx
    .select({
      stored: {
        documentId: DocumentCollaboration.document_id,
        revision: DocumentCollaboration.revision,
        state: DocumentCollaboration.state,
        structureRevision: DocumentCollaboration.structure_revision,
      },
    })
    .from(Document)
    .leftJoin(
      DocumentCollaboration,
      eq(DocumentCollaboration.document_id, Document.id),
    )
    .where(editableDocuments([documentId], userId));
  if (!found) throw new DocumentError("missing");
  return found.stored ?? undefined;
}

/**
 * The writing from before a document was opened in the editor. Writing that
 * can't be read must not look like none.
 */
async function readBlocks(tx: Database, documentId: string) {
  const nodes = await tx
    .select()
    .from(BlockNode)
    .where(eq(BlockNode.document_id, documentId));
  const edges = await tx
    .select()
    .from(BlockEdge)
    .where(eq(BlockEdge.document_id, documentId));
  try {
    return documentBlocks(nodes, edges);
  } catch (cause) {
    if (!(cause instanceof DocumentReadError)) throw cause;
    throw new DocumentError("refused", { cause });
  }
}

async function saveState(
  tx: Database,
  { documentId, revision, state, structureRevision }: StoredDocument,
) {
  const values = { revision, state, structure_revision: structureRevision };
  await tx
    .insert(DocumentCollaboration)
    .values({ ...values, document_id: documentId })
    .onConflictDoUpdate({
      set: values,
      target: DocumentCollaboration.document_id,
    });
}

/**
 * Store everything Journl derives from a write: block rows, references and
 * pending embeddings.
 *
 * @returns Whether a new embedding workflow must be started.
 */
async function saveChange(
  tx: Database,
  document: Document,
  { after, before }: DocumentChange<typeof journlDocument>,
) {
  // Merging can reorganize the text without changing any block.
  const rows = documentSaveTransactions(before, after);
  return (
    rows.length > 0 &&
    (await queueDocumentEmbedding(tx, await saveBlocks(tx, document, rows)))
  );
}

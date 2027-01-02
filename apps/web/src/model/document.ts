import { and, eq, inArray, type SQLWrapper, sql } from "@acme/db";
import type { DbTransaction } from "@acme/db/client";
import {
  BlockEdge,
  BlockNode,
  BlockSearchText,
  Document,
  DocumentCollaboration,
  DocumentEmbedding,
  DocumentReference,
  ExploreClusterMember,
  Page,
} from "@acme/db/schema";
import type { DocumentBlock } from "@acme/document";
import { emptyDocument } from "@acme/document/empty-document";
import { TRPCError } from "@trpc/server";
import { editorParser } from "~/documents/editor-parser";
import { documentSaveTransactions } from "~/documents/save-transactions";
import { documentMoved } from "~/events/definitions";
import { events } from "~/events/server";
import { lockExploreOwner, markExploreDirty } from "~/explore/refresh";
import { queueDocumentEmbedding } from "~/workflows/document-embedding-outbox";
import { saveBlocks } from "./blocks";
import type { Db } from "./db";
import { detachNode, lockTree } from "./tree/order";
import { findPlace } from "./tree/read";
import type { Author } from "./workspace";

/** The columns that an editor needs to open a document. */
export const savedCopy = {
  documentId: DocumentCollaboration.document_id,
  revision: DocumentCollaboration.revision,
  state: DocumentCollaboration.state,
};

/** What an editor opens. Null if the document has no value. */
export async function readSavedCopy(db: Db, documentId: string) {
  const [saved] = await db
    .select(savedCopy)
    .from(DocumentCollaboration)
    .where(eq(DocumentCollaboration.document_id, documentId));
  return saved ?? null;
}

/**
 * Add a document for a page or a journal entry to use. Its value is stored with
 * it, because an editor opens no document without one.
 *
 * Lock the workspace for Explore first if it starts with blocks, as for a save.
 *
 * @param blocks - What it starts with. Without any, it has one empty paragraph,
 *   which gets its row with the first edit.
 */
export async function createDocument(
  tx: DbTransaction,
  author: Author,
  blocks: readonly DocumentBlock[] = [],
) {
  const [document] = await tx
    .insert(Document)
    .values({ user_id: author.userId, workspace_id: author.workspaceId })
    .returning();
  if (!document) throw new Error("The document was not created.");
  const { state } = blocks.length
    ? editorParser.toValue(blocks)
    : emptyDocument(document.id);
  await tx
    .insert(DocumentCollaboration)
    .values({ document_id: document.id, state });
  if (!blocks.length) return document;
  const { updatedAt } = await saveRows(tx, document, [], blocks);
  return { ...document, updated_at: updatedAt };
}

/**
 * Write everything that Journl derives from the value of a document: its block
 * rows, references, search text and pending embeddings. Call it in the
 * transaction that stores the value. Nothing else writes these rows.
 *
 * @param before - The blocks of the value that was stored until now.
 * @returns Whether a new embedding workflow must be started after the commit.
 */
export async function saveRows(
  tx: DbTransaction,
  document: Document,
  before: readonly DocumentBlock[],
  after: readonly DocumentBlock[],
) {
  const rows = documentSaveTransactions(before, after);
  // Merging can reorganize the text without changing any block.
  if (!rows.length) return { embed: false, updatedAt: document.updated_at };
  const saved = await saveBlocks(tx, document, rows);
  const embed = await queueDocumentEmbedding(tx, saved);
  return { embed, updatedAt: saved.updatedAt };
}

/** Delete a document, and the page or journal entry that shows it. */
export async function deleteDocument(
  tx: DbTransaction,
  workspaceId: string,
  id: string,
) {
  const target = and(
    eq(Document.id, id),
    eq(Document.workspace_id, workspaceId),
  );
  await lockTree(tx, workspaceId);
  await lockExploreOwner(tx, workspaceId);
  const [found] = await tx
    .select({ pageId: Page.id })
    .from(Document)
    .leftJoin(Page, eq(Page.document_id, Document.id))
    .where(target)
    .for("update", { of: Document });
  if (!found) return [];
  // The database would delete the page's place in the tree too, but it would
  // not reconnect the rows around it.
  const place =
    found.pageId &&
    (await findPlace(tx, workspaceId, { page_id: found.pageId }));
  if (place) await detachNode(tx, workspaceId, place.node_id);
  await tx
    .delete(DocumentReference)
    .where(
      and(
        eq(DocumentReference.workspace_id, workspaceId),
        eq(DocumentReference.target_document_id, id),
        eq(DocumentReference.target_identity, "route"),
      ),
    );
  await markExploreDirty(tx, workspaceId);
  return tx.delete(Document).where(target).returning();
}

/**
 * Change only where a row belongs. Without its own `updated_at`, every row
 * would count as edited just now, and search would list it as such.
 */
export function rehome(table: { updated_at: SQLWrapper }, workspaceId: string) {
  return {
    updated_at: sql<string>`${table.updated_at}`,
    workspace_id: workspaceId,
  };
}

/** Give documents, and everything stored with them, a new home. */
export async function moveDocuments(
  tx: DbTransaction,
  source: string,
  destination: string,
  documents: string[],
) {
  // Snapshot memberships use a composite FK to the document's current home.
  await tx
    .delete(ExploreClusterMember)
    .where(
      and(
        eq(ExploreClusterMember.workspace_id, source),
        inArray(ExploreClusterMember.document_id, documents),
      ),
    );
  const moved = await tx
    .update(Document)
    .set(rehome(Document, destination))
    .where(
      and(eq(Document.workspace_id, source), inArray(Document.id, documents)),
    )
    .returning({ id: Document.id });
  if (moved.length !== documents.length)
    throw new TRPCError({ code: "CONFLICT" });
  for (const table of [
    BlockNode,
    BlockEdge,
    BlockSearchText,
    DocumentEmbedding,
  ]) {
    await tx
      .update(table)
      .set(rehome(table, destination))
      .where(
        and(
          eq(table.workspace_id, source),
          inArray(table.document_id, documents),
        ),
      );
  }
  await tx
    .update(DocumentReference)
    .set(rehome(DocumentReference, destination))
    .where(
      and(
        eq(DocumentReference.workspace_id, source),
        inArray(DocumentReference.source_document_id, documents),
      ),
    );
  for (const documentId of documents)
    await events.publish(
      documentMoved,
      { documentId },
      { to: [source, destination], tx },
    );
}

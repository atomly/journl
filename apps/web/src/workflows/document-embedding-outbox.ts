import { and, eq, isNull, lt, or, sql } from "@acme/db";
import { db } from "@acme/db/client";
import { Document, DocumentEmbeddingOutbox } from "@acme/db/schema";
import { dispatchExploreRefresh } from "~/explore/dispatch";
import type { TRPCContext } from "~/trpc/trpc";
import { startDocumentEmbedding } from "./document-embedding";

/**
 * No workflow is handling the row: none was started, or it stopped reporting.
 * A healthy run reports every 30 seconds while its document is being edited.
 */
const unhandled = or(
  isNull(DocumentEmbeddingOutbox.dispatched_at),
  lt(DocumentEmbeddingOutbox.dispatched_at, sql`now() - interval '15 minutes'`),
);

/**
 * Record that a document needs new embeddings, in the transaction that changed
 * it. Each edit also postpones the work until the document has been quiet.
 *
 * @returns Whether the caller should call `dispatchDocumentEmbedding` after the
 *   transaction commits. False means a running workflow will pick up the edit.
 */
export async function queueDocumentEmbedding(
  tx: TRPCContext["db"],
  document: { id: string; updatedAt: string },
): Promise<boolean> {
  const pending = {
    document_updated_at: document.updatedAt,
    due_at: sql`now() + interval '30 seconds'`,
  };
  const [row] = await tx
    .insert(DocumentEmbeddingOutbox)
    .values({ ...pending, document_id: document.id })
    .onConflictDoUpdate({
      set: pending,
      target: DocumentEmbeddingOutbox.document_id,
    })
    .returning({ unhandled: sql<boolean>`${unhandled}` });
  return Boolean(row?.unhandled);
}

/**
 * Start the embedding workflow for a queued document, unless one is running.
 *
 * Never throws. The writing is already saved, and the row stays queued for the
 * next edit or the recovery job to try again.
 */
export async function dispatchDocumentEmbedding(documentId: string) {
  try {
    const [claimed] = await db
      .update(DocumentEmbeddingOutbox)
      .set({ dispatched_at: sql`now()` })
      .where(
        and(eq(DocumentEmbeddingOutbox.document_id, documentId), unhandled),
      )
      .returning({ documentId: DocumentEmbeddingOutbox.document_id });
    if (!claimed) return;
    try {
      await startDocumentEmbedding({ documentId });
    } catch (error) {
      await db
        .update(DocumentEmbeddingOutbox)
        .set({ dispatched_at: null })
        .where(eq(DocumentEmbeddingOutbox.document_id, documentId));
      throw error;
    }
    const [document] = await db
      .select({ workspaceId: Document.workspace_id })
      .from(Document)
      .where(eq(Document.id, documentId));
    if (document) await dispatchExploreRefresh(document.workspaceId);
  } catch (error) {
    console.error("Document embedding dispatch deferred to outbox recovery", {
      error,
    });
  }
}

/** Restart embeddings whose workflow never started or died. Runs from cron. */
export async function recoverDocumentEmbeddings() {
  const abandoned = await db
    .select({ documentId: DocumentEmbeddingOutbox.document_id })
    .from(DocumentEmbeddingOutbox)
    .where(unhandled)
    .orderBy(DocumentEmbeddingOutbox.due_at)
    .limit(50);
  for (const { documentId } of abandoned)
    await dispatchDocumentEmbedding(documentId);
}

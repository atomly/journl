import { and, eq, isNull, lt, lte, or, sql } from "@acme/db";
import { db } from "@acme/db/client";
import { Document, DocumentEmbeddingOutbox } from "@acme/db/schema";
import { env } from "~/env";
import { dispatchExploreRefresh } from "~/explore/dispatch";
import { startDocumentEmbedding } from "./document-embedding";

const ready = and(
  lte(DocumentEmbeddingOutbox.due_at, sql`now()`),
  or(
    isNull(DocumentEmbeddingOutbox.dispatched_at),
    lt(
      DocumentEmbeddingOutbox.dispatched_at,
      sql`now() - interval '15 minutes'`,
    ),
  ),
);

export async function dispatchDocumentEmbedding(
  documentId: string,
  userId: string,
) {
  // The disposable browser service only permits provider calls with an explicit key.
  if (env.OPENAI_API_KEY === "fixture") return;
  try {
    const [claimed] = await db
      .update(DocumentEmbeddingOutbox)
      .set({ dispatched_at: sql`now()` })
      .where(and(eq(DocumentEmbeddingOutbox.document_id, documentId), ready))
      .returning();
    if (!claimed) return;
    try {
      await startDocumentEmbedding({
        documentId,
        documentUpdatedAt: claimed.document_updated_at,
        outbox: true,
        userId,
      });
    } catch (error) {
      await db
        .update(DocumentEmbeddingOutbox)
        .set({ dispatched_at: null })
        .where(
          and(
            eq(DocumentEmbeddingOutbox.document_id, documentId),
            eq(
              DocumentEmbeddingOutbox.document_updated_at,
              claimed.document_updated_at,
            ),
          ),
        );
      throw error;
    }
    await dispatchExploreRefresh(userId);
  } catch (error) {
    console.error("Document embedding dispatch deferred to outbox recovery", {
      error,
    });
  }
}

export async function recoverDocumentEmbeddings() {
  if (env.OPENAI_API_KEY === "fixture") return;
  const due = await db
    .select({
      documentId: Document.id,
      userId: Document.user_id,
    })
    .from(DocumentEmbeddingOutbox)
    .innerJoin(Document, eq(Document.id, DocumentEmbeddingOutbox.document_id))
    .where(ready)
    .orderBy(DocumentEmbeddingOutbox.due_at)
    .limit(50);
  for (const request of due)
    await dispatchDocumentEmbedding(request.documentId, request.userId);
}

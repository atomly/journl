import { snakeCase, timestamp, uuid } from "drizzle-orm/pg-core";
import { Document } from "./document.schema.ts";

/**
 * Documents whose embeddings are older than their writing.
 *
 * The row is written in the same transaction as the edit, so the work survives
 * a crash before its workflow starts. Finishing the embedding deletes the row.
 */
export const DocumentEmbeddingOutbox = snakeCase.table.withRLS(
  "document_embedding_outbox",
  {
    document_id: uuid()
      .primaryKey()
      .references(() => Document.id, { onDelete: "cascade" }),
    /** Version to embed. Newer edits move it forward. */
    document_updated_at: timestamp({
      mode: "string",
      withTimezone: true,
    }).notNull(),
    /** When the document has been quiet long enough to embed. */
    due_at: timestamp({ mode: "string", withTimezone: true }).notNull(),
    /** Last sign of life from the workflow handling this row. */
    dispatched_at: timestamp({ mode: "string", withTimezone: true }),
  },
);

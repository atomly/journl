import { pgTable, timestamp, uuid } from "drizzle-orm/pg-core";
import { Document } from "./document.schema.ts";

export const DocumentEmbeddingOutbox = pgTable("document_embedding_outbox", {
  document_id: uuid()
    .primaryKey()
    .references(() => Document.id, { onDelete: "cascade" }),
  document_updated_at: timestamp({
    mode: "string",
    withTimezone: true,
  }).notNull(),
  due_at: timestamp({ mode: "string", withTimezone: true }).notNull(),
  dispatched_at: timestamp({ mode: "string", withTimezone: true }),
});

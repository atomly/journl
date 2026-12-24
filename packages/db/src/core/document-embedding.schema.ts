import { sql } from "drizzle-orm";
import { check, index, snakeCase, text, vector } from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-orm/zod";
import { z } from "zod";
import { user } from "../auth/user.schema.ts";
import { JSONB_LIMITS } from "../constants/resource-limits.ts";
import { Document } from "./document.schema.ts";
import { workspaceKey } from "./workspace.schema.ts";

const VECTOR_DIMENSIONS = 1536;

const zMetadata = z.object({
  documentTitle: z.string(),
  excerptKeywords: z.string(),
  sectionSummary: z.string(),
});

export const DocumentEmbedding = snakeCase.table.withRLS(
  "document_embedding",
  (t) => ({
    id: t.uuid().notNull().primaryKey().defaultRandom(),
    workspace_id: workspaceKey(),
    user_id: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    document_id: t
      .uuid()
      .notNull()
      .references(() => Document.id, { onDelete: "cascade" }),
    vector: vector({ dimensions: VECTOR_DIMENSIONS }).notNull(),
    /**
     * Model that made the vector. Only vectors from the same model compare.
     * The default labels rows saved before this column existed. Remove it
     * before changing the model.
     */
    model: text().notNull().default("openai/text-embedding-3-small"),
    chunk_id: t.integer().notNull(),
    chunk_markdown_text: text("chunk_markdown_text").notNull(),
    chunk_raw_text: text("chunk_raw_text").notNull(),
    metadata: t.jsonb().notNull().$type<z.infer<typeof zMetadata>>(),
    created_at: t
      .timestamp({ mode: "string", withTimezone: true })
      .defaultNow()
      .notNull(),
    updated_at: t
      .timestamp({ mode: "string", withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdateFn(() => sql`now()`),
  }),
  (t) => [
    // HNSW index for efficient similarity search
    index("document_embedding_hnsw_index").using(
      "hnsw",
      t.vector.op("vector_cosine_ops"),
    ),
    // Resource protection constraints
    check(
      "chunk_markdown_text_length",
      sql`length(${t.chunk_markdown_text}) <= ${sql.raw(String(JSONB_LIMITS.CHUNK_TEXT))}`,
    ),
    check(
      "chunk_raw_text_length",
      sql`length(${t.chunk_raw_text}) <= ${sql.raw(String(JSONB_LIMITS.CHUNK_TEXT))}`,
    ),
  ],
);

export type DocumentEmbedding = typeof DocumentEmbedding.$inferSelect;

export const zInsertDocumentEmbedding = createInsertSchema(DocumentEmbedding, {
  metadata: zMetadata,
  // Required despite the default, so new rows always name their real model.
  model: z.string(),
}).pick({
  user_id: true,
  workspace_id: true,
  document_id: true,
  vector: true,
  model: true,
  chunk_id: true,
  chunk_markdown_text: true,
  chunk_raw_text: true,
  metadata: true,
});

export const zDocumentEmbedding = createSelectSchema(DocumentEmbedding);

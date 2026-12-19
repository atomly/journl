import { index, primaryKey, snakeCase } from "drizzle-orm/pg-core";
import { Document } from "./document.schema.ts";

/**
 * Shared editing state of a document, whatever points at it (a page, a journal
 * entry, or a future type).
 *
 * Block rows remain the readable copy used by search, references and the API.
 * A commit updates both in one transaction. The row is created the first time
 * someone opens the document for editing.
 */
export const DocumentCollaboration = snakeCase.table.withRLS(
  "document_collaboration",
  (t) => ({
    document_id: t
      .uuid()
      .primaryKey()
      .references(() => Document.id, { onDelete: "cascade" }),
    /** Number of accepted commits. Each commit advances it by one. */
    revision: t.integer().notNull().default(0),
    /** Complete Yjs document, base64 encoded. */
    state: t.text().notNull(),
    /**
     * Last revision that moved, removed or replaced a block. Yjs cannot always
     * merge text typed before such a change, so older edits are checked first.
     */
    structure_revision: t.integer().notNull().default(0),
  }),
);

/**
 * One accepted write. The writer chooses the ID, so repeating a request after
 * a lost response returns the original result instead of writing twice.
 */
export const DocumentCommit = snakeCase.table.withRLS(
  "document_commit",
  (t) => ({
    document_id: t
      .uuid()
      .notNull()
      .references(() => DocumentCollaboration.document_id, {
        onDelete: "cascade",
      }),
    id: t.uuid().notNull(),
    /**
     * Shared state before this commit. Kept for recent commits only, to merge
     * late structural edits and to send small updates over the event stream.
     */
    previous_state: t.text(),
    revision: t.integer().notNull(),
  }),
  (t) => [
    primaryKey({ columns: [t.document_id, t.id] }),
    index().on(t.document_id, t.revision),
  ],
);

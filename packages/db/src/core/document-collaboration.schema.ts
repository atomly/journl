import { primaryKey, snakeCase } from "drizzle-orm/pg-core";
import { Document } from "./document.schema.ts";

/**
 * Shared editing state of a document, whatever points at it (a page, a journal
 * entry, or a future type).
 *
 * This is the original of everything that somebody wrote. `BlockNode` and
 * `BlockEdge` are only made from it, for search, references and the API, in the
 * same transaction. The row is created with the document. Without it, no editor
 * opens the document.
 */
export const DocumentCollaboration = snakeCase.table.withRLS(
  "document_collaboration",
  (t) => ({
    document_id: t
      .uuid()
      .primaryKey()
      .references(() => Document.id, { onDelete: "cascade" }),
    /** Goes up by one with every save. */
    revision: t.integer().notNull().default(0),
    /** Complete Yjs document, base64 encoded. */
    state: t.text().notNull(),
    /**
     * Only for going back to the version before 2027-01. It compares an older
     * edit with everything since then.
     */
    structure_revision: t.integer().notNull().default(0),
  }),
);

/**
 * Work that is saved once by its ID, because it arrives again after a lost
 * answer. Yjs can't recognise either of the two:
 *
 * - The assistant's run, in `/api/ai/document-writer`. Each try writes new text.
 * - The new title of a page, in `renamePage`. It is no part of the note.
 *
 * Edits from a browser need no ID. Yjs knows if a note has them already.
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
  }),
  (t) => [primaryKey({ columns: [t.document_id, t.id] })],
);

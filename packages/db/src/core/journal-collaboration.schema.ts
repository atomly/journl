import { index, pgTable, primaryKey, unique } from "drizzle-orm/pg-core";
import { user } from "../auth/user.schema.ts";
import { Document } from "./document.schema.ts";

// Reserve the canonical ID and Yjs baseline before the first write. An empty
// date is still absent from JournalEntry and from the user's list of entries.
export const JournalCollaboration = pgTable(
  "journal_collaboration",
  (t) => ({
    id: t.uuid().primaryKey(),
    user_id: t
      .text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    date: t.date({ mode: "string" }).notNull(),
    document_id: t
      .uuid()
      .references(() => Document.id, { onDelete: "cascade" }),
    agent_revision: t.integer().notNull().default(0),
    structure_revision: t.integer().notNull().default(0),
    state: t.text().notNull(),
    revision: t.integer().notNull().default(0),
    source_updated_at: t.timestamp({ mode: "string", withTimezone: true }),
  }),
  (t) => [unique().on(t.user_id, t.date)],
).enableRLS();

export const JournalCollaborationCommit = pgTable(
  "journal_collaboration_commit",
  (t) => ({
    session_id: t
      .uuid()
      .notNull()
      .references(() => JournalCollaboration.id, { onDelete: "cascade" }),
    id: t.uuid().notNull(),
    agent_blocks: t.uuid().array(),
    previous_state: t.text(),
    revision: t.integer().notNull(),
  }),
  (t) => [
    primaryKey({ columns: [t.session_id, t.id] }),
    index().on(t.session_id, t.revision),
  ],
).enableRLS();

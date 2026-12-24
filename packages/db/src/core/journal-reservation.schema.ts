import { primaryKey, snakeCase } from "drizzle-orm/pg-core";
import { user } from "../auth/user.schema.ts";
import { Document } from "./document.schema.ts";
import { workspaceKey } from "./workspace.schema.ts";

/**
 * The document that an empty journal date will use once something is written.
 *
 * Two tabs can open the same empty date, and both need one document to edit.
 * Creating a JournalEntry that early would list dates with no writing in them.
 * The first commit turns the reservation into a JournalEntry.
 */
export const JournalReservation = snakeCase.table.withRLS(
  "journal_reservation",
  (t) => ({
    date: t.date({ mode: "string" }).notNull(),
    document_id: t
      .uuid()
      .notNull()
      .unique()
      .references(() => Document.id, { onDelete: "cascade" }),
    workspace_id: workspaceKey(),
    user_id: t
      .text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  }),
  (t) => [primaryKey({ columns: [t.user_id, t.workspace_id, t.date] })],
);

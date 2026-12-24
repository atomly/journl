import { sql } from "drizzle-orm";
import { snakeCase, text, unique } from "drizzle-orm/pg-core";
import { createSelectSchema } from "drizzle-orm/zod";
import z from "zod/v4";
import { user } from "../auth/user.schema.ts";
import { Document } from "./document.schema.ts";
import { workspaceKey } from "./workspace.schema.ts";

export const JournalEntry = snakeCase.table.withRLS(
  "journal_entry",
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
    date: t.date({ mode: "string" }).notNull(),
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
    // One entry per workspace and day. It also orders the journal.
    unique("journal_entry_workspace_date").on(t.workspace_id, t.date),
  ],
);

export type JournalEntry = typeof JournalEntry.$inferSelect;

export const zJournalEntry = createSelectSchema(JournalEntry);

export const zJournalEntryDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .describe("The date of the journal entry in YYYY-MM-DD format.");
